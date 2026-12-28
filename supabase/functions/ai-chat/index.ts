// supabase/functions/ai-chat/index.ts
// Entry point: auth, conversation setup, memory, agent run, response.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { TOTAL_TIMEOUT_MS } from "./config.ts";
import type { AIMessage, PhotoItem, ToolContext } from "./types.ts";
import {
  describeError,
  getOptionalEnv,
  getRequiredEnv,
  getTavilyKey,
  sleep,
} from "./lib/util.ts";
import { baseHeaders, jsonResponse } from "./lib/http.ts";
import { resolveTimeZone } from "./lib/time.ts";
import {
  AUTH_INVALID_MESSAGE,
  AUTH_REQUIRED_MESSAGE,
  UUID_PATTERN,
  authenticateUser,
  extractLocationTag,
  parseRequestBody,
  validateMessage,
} from "./request.ts";
import {
  conversationExists,
  createConversation,
  loadHistory,
  saveExchange,
  touchConversation,
} from "./history/store.ts";
import { trimHistory } from "./history/trim.ts";
import { buildSystemPrompt, type MemoryContext } from "./prompt/system.ts";
import { addFact, loadFacts, loadRecentSummaries } from "./memory/store.ts";
import { summarizePreviousConversation } from "./memory/summary.ts";
import { describePhotos, withPhotoDescription } from "./attachments/describe.ts";
import { lookupPhotoSubject } from "./attachments/visual-search.ts";
import { startAgent } from "./agent.ts";
import { routeCapability, type Capability } from "./routing/capability.ts";
import { createVideoPort, uuidFromText } from "./video/port.ts";
import { pinModel, scopeToTurn, turnKeyOf, withVideoRules } from "./video/mode.ts";
import { prepareIllustration } from "./images/illustrate.ts";
import { createSseResponse } from "./sse.ts";
import { giveBackMessage, takeMessage } from "./quota/gate.ts";
import { readLimits } from "./quota/limits.ts";

const RECALL_PATTERN =
  /(کجا\s*بودیم|ادامه\s*بده|ادامه\s*اش|ادامه‌اش|یادته|یادت\s*هست|قبلا|قبلاً|دفعه\s*قبل|دفعه‌ی\s*قبل|where\s+were\s+we|pick\s+up\s+where|continue\s+where|last\s+time|remember\s+when)/i;
const RECALL_MAX_LENGTH = 300;

const BACKGROUND_DELAY_MS = 8_000;
const SUMMARY_TIMEOUT_MS = 20_000;

const VIDEO_SOURCE_BUCKET = "videos";
const MAX_VIDEO_SOURCE_IMAGE_CHARS = 1_500_000;

function decodeVideoSourceImage(dataUrl: string): {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly extension: string;
} | null {
  if (dataUrl.length > MAX_VIDEO_SOURCE_IMAGE_CHARS) return null;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) return null;
  try {
    const binary = atob(match[2]);
    if (binary.length === 0 || binary.length > 1_100_000) return null;
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const format = match[1];
    return {
      bytes,
      contentType: `image/${format}`,
      extension: format === "jpeg" ? "jpg" : format,
    };
  } catch {
    return null;
  }
}

async function uploadVideoSourceImage(
  adminClient: ReturnType<typeof createClient>,
  userId: string,
  dataUrl: string,
  requestKey: string,
  index: number,
): Promise<string | null> {
  const decoded = decodeVideoSourceImage(dataUrl);
  if (!decoded) return null;
  const sourceId = await uuidFromText(`${userId}|${requestKey}|${index}`);
  const path = `${userId}/source/${sourceId}.${decoded.extension}`;
  const { error } = await adminClient.storage
    .from(VIDEO_SOURCE_BUCKET)
    .upload(path, decoded.bytes, {
      contentType: decoded.contentType,
      upsert: true,
    });
  if (error) {
    console.error("video source image upload failed:", error.message);
    return null;
  }
  return path;
}

async function deleteVideoSourceImages(
  adminClient: ReturnType<typeof createClient>,
  paths: readonly string[],
): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await adminClient.storage.from(VIDEO_SOURCE_BUCKET).remove([...paths]);
  if (error) console.error("video source image cleanup failed:", error.message);
}

async function collectChunks(
  chunks: AsyncGenerator<string, void, void>,
): Promise<string> {
  let content = "";

  for await (const chunk of chunks) {
    content += chunk;
  }

  return content;
}

// Keeps a task alive after the response is sent when the runtime supports it.
function runInBackground(task: Promise<unknown>): void {
  const runtime = (
    globalThis as {
      EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
    }
  ).EdgeRuntime;

  if (runtime?.waitUntil) {
    runtime.waitUntil(task);
  }
}

Deno.serve(async (request: Request): Promise<Response> => {
  const requestId = crypto.randomUUID();

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: baseHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(
      {
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only POST requests are allowed.",
          retryable: false,
        },
        requestId,
      },
      405,
    );
  }

  // Gives back the counted message when the assistant could not answer. It
  // does nothing until a message has really been counted below.
  let refund: () => Promise<void> = async () => {};

  try {
    const supabaseUrl = getRequiredEnv("SUPABASE_URL");
    const supabaseAnonKey = getRequiredEnv("SUPABASE_ANON_KEY");
    const serviceRoleKey = getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");

    const user = await authenticateUser(request, supabaseUrl, supabaseAnonKey);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const rawBody: unknown = await request.json();
    const body = parseRequestBody(rawBody);
    const extracted = extractLocationTag(body.message ?? "");
    const photos = body.images;
    const message = validateMessage(extracted.text, photos.length > 0);
    const location = body.location ?? extracted.location;

    // Fair use: this message is counted in the database before any AI quota is
    // spent. A user over the daily limit of their plan is stopped here; if the
    // database cannot be asked, the user is let through (and it is logged).
    const decision = await takeMessage(
      adminClient,
      user.id,
      readLimits(getOptionalEnv),
    );

    if (decision && !decision.allowed) {
      return jsonResponse(
        {
          success: false,
          error: {
            code: "QUOTA_EXCEEDED",
            message: `Daily limit reached: ${decision.used} of ${decision.quota} messages on the ${decision.plan} plan.`,
            retryable: false,
          },
          requestId,
        },
        429,
      );
    }

    if (decision) {
      const countedUserId = user.id;

      refund = () => giveBackMessage(adminClient, countedUserId);
    }

    let conversationId = body.conversationId;
    const isNewConversation = !conversationId;

    if (conversationId) {
      const exists =
        UUID_PATTERN.test(conversationId) &&
        (await conversationExists(adminClient, user.id, conversationId));

      if (!exists) {
        await refund();

        return jsonResponse(
          {
            success: false,
            error: {
              code: "CONVERSATION_NOT_FOUND",
              message:
                "The requested conversation does not exist or does not belong to the current user.",
              retryable: false,
            },
            requestId,
          },
          404,
        );
      }
    } else {
      conversationId = await createConversation(adminClient, user.id);
    }

    const wantsRecall =
      message.length <= RECALL_MAX_LENGTH && RECALL_PATTERN.test(message);

    // A recall question in a brand new chat needs the previous chat's summary
    // right now, so it is created before the answer.
    if (isNewConversation && wantsRecall) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SUMMARY_TIMEOUT_MS);

      try {
        await summarizePreviousConversation(
          adminClient,
          user.id,
          conversationId,
          controller.signal,
        );
      } finally {
        clearTimeout(timer);
      }
    }

    const [storedHistory, facts, summaries] = await Promise.all([
      loadHistory(adminClient, user.id, conversationId),
      body.mode === "voice" ? Promise.resolve<string[]>([]) : loadFacts(adminClient, user.id),
      wantsRecall
        ? loadRecentSummaries(adminClient, user.id, conversationId)
        : Promise.resolve<string[]>([]),
    ]);

    const history = body.mode === "voice"
      ? trimHistory(storedHistory.slice(-6)).map((item) => ({ ...item, content: item.content.slice(-700) }))
      : trimHistory(storedHistory);
    const memory: MemoryContext = { facts, summaries };
    const activeUserId = user.id;

    // The door to the video function, with this person's own sign-in. It is
    // always built, but the chat model is only offered the create_video tool
    // when the turn is about making a video: the app is in video mode (the
    // /video address) or the router decided so from the words of the chat.
    const video = scopeToTurn(
      pinModel(
        createVideoPort({
          baseUrl: supabaseUrl,
          authorization: request.headers.get("Authorization") ?? "",
          conversationId,
          apiKey: supabaseAnonKey,
          images: photos,
          uploadImage: (dataUrl, requestKey, index) =>
            uploadVideoSourceImage(adminClient, user.id, dataUrl, requestKey, index),
          deleteImages: (paths) => deleteVideoSourceImages(adminClient, paths),
        }),
        body.videoModel,
      ),
      turnKeyOf(conversationId, history.length, message),
    );

    const ctx: ToolContext = {
      now: new Date(),
      timeZone: resolveTimeZone(body.timeZone),
      location,
      lang: /[\u0600-\u06FF]/.test(message) ? "fa" : "en",
      tavilyKey: getTavilyKey(),
      memory: {
        remember: (text: string) => addFact(adminClient, activeUserId, text),
      },
      video,
    };

    console.log(
      `request ${requestId}: web_search=${ctx.tavilyKey ? "on" : "off"}, location=${ctx.location ? "yes" : "no"}, history=${history.length}, facts=${facts.length}, summaries=${summaries.length}, photos=${photos.length}`,
    );

    // In a new chat the previous chat is summarized shortly after the answer
    // starts, so the next new chat can recall it.
    if (isNewConversation && !wantsRecall && body.mode !== "voice") {
      const currentId = conversationId;

      runInBackground(
        (async () => {
          await sleep(BACKGROUND_DELAY_MS);

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), SUMMARY_TIMEOUT_MS);

          try {
            await summarizePreviousConversation(
              adminClient,
              activeUserId,
              currentId,
              controller.signal,
            );
          } finally {
            clearTimeout(timer);
          }
        })(),
      );
    }

    const master = new AbortController();
    const totalTimer = setTimeout(() => master.abort(), TOTAL_TIMEOUT_MS);

    // What the stored history keeps as the user's message. Photos are never
    // stored; when there are some, it holds what they showed instead.
    let storedMessage = message;

    let started: Awaited<ReturnType<typeof startAgent>>;

    try {
      // Photos are looked at once, by a vision model in a small request of
      // its own. Everything after that works on its text description, so the
      // normal models, tools and rules are used.
      let userText = message;

      if (photos.length > 0) {
        const seen = await describePhotos(photos, message, master.signal);

        if (!seen.ok) {
          clearTimeout(totalTimer);
          await refund();

          console.error(
            `request ${requestId}: photo analysis failed: ${seen.error}`,
          );

          return jsonResponse(
            {
              success: false,
              error: {
                code: "AI_PROVIDER_ERROR",
                message: seen.error,
                retryable: seen.retryable,
              },
              requestId,
              conversationId,
            },
            502,
          );
        }

        userText = withPhotoDescription(message, photos.length, seen.text);
        // The history keeps only what the photos show. The web lookup is for
        // this answer; it is not stored.
        storedMessage = userText;

        // Visual search: the main subject of the photo is searched on the web
        // (never for a person's face), so the answer can name and explain it.
        const lookup = await lookupPhotoSubject(seen.search, ctx, master.signal);

        if (lookup) {
          userText = `${userText}\n\n${lookup}`;
        }
      }

      const conversation: AIMessage[] = [
        ...history,
        { role: "user", content: userText },
      ];

      // Pictures of the subject are chosen beside the answer (never when the
      // user sent photos of their own).
      // It starts beside the router, so no time is lost; it is dropped when
      // the turn turns out to be about making a video.
      const startedIllustration: Promise<readonly PhotoItem[]> | null =
        photos.length === 0 && body.mode !== "video" && body.mode !== "voice"
          ? prepareIllustration(conversation, master.signal)
          : null;

      // What kind of question is this? The answer decides which prompt rules
      // and tools the model receives (null = unknown: everything except the
      // video tool). The /video address always means video.
      const capability: Capability | null =
        body.mode === "voice"
          ? "attach"
          : body.mode === "video"
            ? "video"
            : await routeCapability(conversation, master.signal);
      const videoMode = capability === "video";
      const illustration = videoMode ? null : startedIllustration;

      if (videoMode) {
        // Nobody waits for the dropped pictures; a late failure must not
        // surface as an unhandled error.
        void startedIllustration?.catch(() => undefined);
      }

      const basePrompt = body.mode === "voice"
        ? (ctx.lang === "fa"
          ? "تو دستیار صوتی Mass Diamond هستی. فارسی طبیعی، روان و محاوره‌ای صحبت کن. پاسخ را مستقیم، کوتاه و دوستانه بده؛ معمولاً ۱ تا ۴ جمله. برای مکالمهٔ عادی هیچ ابزار، جست‌وجو یا مقدمهٔ طولانی لازم نیست. از متن و سابقهٔ کوتاه گفتگو برای فهم منظور استفاده کن. اگر پرسش مبهم است فقط یک سؤال کوتاه بپرس. اطلاعات، عدد یا خبر روز را حدس نزن؛ اگر موضوع به اطلاعات زنده نیاز دارد، شفاف بگو که برای بررسی دقیق باید جست‌وجو انجام شود. در موضوعات پزشکی تشخیص یا تجویز شخصی نده؛ در خطر فوری، مراجعهٔ فوری به اورژانس را توصیه کن. متن گفتار ممکن است خطای تشخیص داشته باشد؛ فقط خطاهای واضح را اصلاح کن و اگر معنی نامشخص است سؤال کن. بدون سلام تکراری یا توضیح دربارهٔ ابزارها جواب بده."
          : "You are Mass Diamond's voice assistant. Reply naturally and conversationally in the user's language. Be direct, concise and warm, usually 1–4 sentences. For ordinary conversation, do not use tools, web search, or long introductions. Use the short conversation history to understand context. If unclear, ask one brief question. Never guess current facts, numbers, or news; say when live lookup is needed. For medical topics, do not diagnose or prescribe; advise emergency help for immediate danger. Speech transcripts may contain recognition errors: silently fix only obvious errors and ask if meaning is unclear. Avoid repeated greetings and do not mention internal tools.")
        : buildSystemPrompt(ctx, memory, capability, photos.length);

      const aiMessages: AIMessage[] = [
        {
          role: "system",
          content: videoMode ? withVideoRules(basePrompt) : basePrompt,
        },
        ...conversation,
      ];

      started = await startAgent(
        aiMessages,
        ctx,
        master.signal,
        capability,
        illustration,
      );
    } catch (error) {
      clearTimeout(totalTimer);
      throw error;
    }

    if (!started.success) {
      clearTimeout(totalTimer);
      await refund();

      console.error(
        `request ${requestId}: AI start failed: ${started.error.slice(0, 300)}`,
      );

      return jsonResponse(
        {
          success: false,
          error: {
            code: "AI_PROVIDER_ERROR",
            message: started.error.slice(0, 300),
            retryable: started.retryable,
          },
          requestId,
          conversationId,
        },
        502,
      );
    }

    if (body.stream) {
      return createSseResponse({
        chunks: started.chunks,
        provider: started.provider,
        model: started.model,
        requestId,
        conversationId,
        userId: user.id,
        userMessage: storedMessage,
        adminClient,
        master,
        totalTimer,
      });
    }

    let content: string;

    try {
      content = (await collectChunks(started.chunks)).trim();
    } catch (error) {
      await refund();

      console.error(
        `request ${requestId}: generation failed: ${describeError(error).slice(0, 300)}`,
      );

      return jsonResponse(
        {
          success: false,
          error: {
            code: "AI_PROVIDER_ERROR",
            message: describeError(error).slice(0, 300),
            retryable: true,
          },
          requestId,
          conversationId,
        },
        502,
      );
    } finally {
      clearTimeout(totalTimer);
    }

    if (!content) {
      await refund();

      return jsonResponse(
        {
          success: false,
          error: {
            code: "AI_PROVIDER_ERROR",
            message: "The AI provider returned an empty response.",
            retryable: true,
          },
          requestId,
          conversationId,
        },
        502,
      );
    }

    try {
      await saveExchange(
        adminClient,
        user.id,
        conversationId,
        storedMessage,
        content,
      );
      await touchConversation(adminClient, user.id, conversationId);
    } catch (saveError) {
      console.error(
        `request ${requestId}: failed to save the exchange: ${describeError(saveError)}`,
      );
    }

    return jsonResponse({
      success: true,
      requestId,
      conversationId,
      message: { role: "assistant", content },
      provider: started.provider,
      model: started.model,
    });
  } catch (error) {
    const message = describeError(error);

    const isAuthError =
      message === AUTH_REQUIRED_MESSAGE || message === AUTH_INVALID_MESSAGE;

    console.error(`request ${requestId}: failed: ${message.slice(0, 300)}`);

    await refund();

    return jsonResponse(
      {
        success: false,
        error: {
          code: isAuthError ? "AUTH_REQUIRED" : "INTERNAL_ERROR",
          message,
          retryable: !isAuthError,
        },
        requestId,
      },
      isAuthError ? 401 : 500,
    );
  }
});

// end of index.ts
