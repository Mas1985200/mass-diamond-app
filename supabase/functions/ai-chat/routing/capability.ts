// supabase/functions/ai-chat/routing/capability.ts
// Decides, before the main answer, what KIND of question the user asked, so the
// main model receives only the prompt rules and tool schemas it needs. A lean
// request leaves the model's token budget for thinking instead of for unused
// instructions, which is what raises the quality of its reasoning.
//
// The decision is made by a small model, so it works in every language and on
// every topic. If anything goes wrong the result is null and the full prompt
// and every tool are used (the old behaviour).

import {
  readTurn,
  requestRound,
  type ReasoningEffort,
} from "../providers/groq.ts";
import { cooldownLeftMs, markCooldown } from "../providers/cooldown.ts";
import { groqApiKey, groqModels } from "../providers/models.ts";
import type { AIMessage, OAIMessage, ToolDefinition } from "../types.ts";

export type Capability =
  | "chat"
  | "know"
  | "fresh"
  | "place"
  | "time"
  | "attach"
  // Making a video, film or animation. The router picks it from the words of
  // the conversation (in any language); the app also sets it when the user is
  // in the video mode (the /video address).
  | "video";

export const ROUTER_TIMEOUT_MS = 3_500;
const CONTEXT_MESSAGES = 3;
const CONTEXT_CHARS = 400;

// Only conversations that mention video production or a video-related
// follow-up need the extra model-based safety router. For every other request,
// null is the established safe fallback: all useful tools remain available,
// while paid video-generation tools stay excluded.
const VIDEO_CONTEXT_PATTERN =
  /(?:video|film|movie|animation|anime|clip|reel|trailer|shorts?|ویدیو|ویدئو|فیلم|انیمیشن|کلیپ|ریل|تیزر|موشن|فيديو|فيلم|مقطع|انيميشن|animasyon|pel[ií]cula|animaci[oó]n|cortometraje|v[ií]deo|vid[eé]o|animation|clip|bande[- ]annonce|видео|фильм|анимац|ролик|视频|影片|电影|动画|短片|動画|ビデオ|映画|동영상|영화|애니메이션|वीडियो|फ़िल्म|फिल्म|चलचित्र|एनीमेशन)/iu;

export function hasVideoContext(messages: readonly AIMessage[]): boolean {
  return messages
    .slice(-CONTEXT_MESSAGES)
    .some((message) => VIDEO_CONTEXT_PATTERN.test(message.content));
}

const ATTACH_CONTEXT_PATTERN =
  /(?:what(?:'s| is) this|look at this|what am i looking at|this picture|این چیه|این چیست|این عکسو ببین|این تصویر رو ببین|چی توی این عکس|¿qué es esto|was ist das|что это|这是什么|これは何|이게 뭐야|यह क्या है)/iu;

const IMAGE_REQUEST_PATTERN =
  /(?:\b(?:photo|picture|image|diagram|show me a picture|draw me)\b|عکس|تصویر|عکسی|نقاشی|تصویرسازی|фото|картинк|图片|照片|写真|画像|사진|그림|फोटो|चित्र|imagen|fotografía|foto|bild|immagine|imagem)/iu;

// Keep the extra router only for requests where a missing attachment or a
// paid video action may be involved. Ordinary questions use the safe full-tool
// fallback instead of paying for a second model round trip.
export function needsCapabilityRouter(messages: readonly AIMessage[]): boolean {
  return messages.slice(-CONTEXT_MESSAGES).some((message) =>
    VIDEO_CONTEXT_PATTERN.test(message.content) ||
    ATTACH_CONTEXT_PATTERN.test(message.content) ||
    IMAGE_REQUEST_PATTERN.test(message.content)
  );
}

// The only tools each kind of question may use. Single source of truth for
// both the tool list and the prompt rules, so they can never disagree.
export const TOOLS_BY_CAPABILITY: Record<Capability, readonly string[]> = {
  chat: ["remember"],
  know: ["lookup_knowledge", "lookup_medical"],
  fresh: ["web_search", "get_market_prices"],
  place: ["find_place"],
  time: ["get_datetime"],
  // The user points at something they sent that is not there: no tool can help.
  attach: [],
  // Video mode: every message is about making a video or a film.
  video: ["create_video", "make_film"],
};

// The tools that only belong to a conversation about making a video or a film.
const VIDEO_ONLY_TOOLS: readonly string[] = ["create_video", "make_film"];

// null = unknown: every tool is offered, except the ones that make a video or
// a film. A video costs the person credits and server time, so it is only ever
// started when the conversation was clearly about making one (capability
// "video").
export function offersTool(
  capability: Capability | null,
  toolName: string,
): boolean {
  if (capability === null) {
    return !VIDEO_ONLY_TOOLS.includes(toolName);
  }

  return TOOLS_BY_CAPABILITY[capability].includes(toolName);
}

export function selectTools(
  tools: readonly ToolDefinition[],
  capability: Capability | null,
): ToolDefinition[] {
  return tools.filter((tool) => offersTool(capability, tool.function.name));
}

// Short "where is X" style questions must always use the map tool.
// Persian covers formal and colloquial spellings: کجاست، کجاس، کجایه، کجایت،
// کجاش، کجا هست. It is tested on text that went through normalizeForMatching,
// so it is written with the Persian letters ک and ی and the plain alef (ادرس
// stands for آدرس too). "Address" of something that is not a place (an email, a
// website, an IP) is not a place question, so those words are excluded.
const PERSIAN_PLACE_PATTERN =
  /(کجاست|کجاس|کجایه|کجایت|کجاش|کجا\s?است|کجا\s?هست|لوکیشن|ادرس(?!\s+(?:ای\s?میل|میل|ip|ایپی|وب|سایت|اینترنتی|url|لینک|کیف|ولت|wallet|مک|mac|اینستاگرام|تلگرام|ربات)(?![\p{L}\p{N}]))|where\s+is|where's)/iu;

// "Where is / where is it located" in the other languages of the app. Each
// phrase names a place being looked for, never a bare "where" (so "where can I
// buy" or "где купить" are not matched). Words are whole words, written with and
// without accents because people type without them.
const WORD_PLACE_PATTERN = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:" +
    [
      // Spanish, Portuguese, French, Italian.
      "d[oó]nde\\s+(?:est[aá]n?|queda[n]?|se\\s+encuentra[n]?|se\\s+ubica[n]?)",
      "onde\\s+(?:fica[m]?|se\\s+localiza|se\\s+encontra)",
      "o[uù]\\s+(?:est|se\\s+trouve[n]?t?|se\\s+situe[n]?t?)",
      "dov['’]?[eè]",
      "dove\\s+(?:si\\s+trova[n]?|si\\s+trovano|si\\s+situa)",
      // German.
      "wo\\s+(?:ist|liegt|befindet\\s+sich|sind|liegen)",
      // Turkish.
      "nerede(?:dir)?",
      "nerde",
      // Russian.
      "где\\s+(?:находится|находятся|расположен[аоы]?|располагается)",
      // Arabic (after normalizeForMatching, whose ي is the Persian ی).
      "[أاإ]ین\\s+(?:یقع|تقع|یوجد|توجد|موقع)",
      // Hindi.
      "कहाँ\\s+(?:है|हैं|स्थित)",
      "कहां\\s+(?:है|हैं|स्थित)",
    ].join("|") +
    ")(?![\\p{L}\\p{N}])",
  "iu",
);

// Chinese, Japanese and Korean are written without spaces, so no word edges.
const CJK_PLACE_PATTERN =
  /(在哪(?:里|裡|儿|兒)|在哪[?？]?\s*$|どこにあ(?:る|ります)|어디에\s?있)/u;

// The same Persian word is typed in several ways: Arabic keyboards give ي and
// ك, people drop the long alef (آ), add vowel marks or stretch letters, and
// phones insert a zero-width non-joiner. Folding them all to one form lets a
// rule match every spelling instead of listing each one.
export function normalizeForMatching(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/\u200C/g, "")
    .replace(/\u0622/g, "\u0627");
}

// Every line must be short, so a long paragraph is never mistaken for a place
// question. Several short lines (one place per line) are allowed together.
const PLACE_QUESTION_MAX_LINE_LENGTH = 200;
const PLACE_QUESTION_MAX_TOTAL_LENGTH = 1_000;

export function lastUserText(messages: readonly AIMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (message && message.role === "user") {
      return message.content;
    }
  }

  return "";
}

// The photo description is written into the user's message by the app (see
// attachments/describe.ts). A message that carries it is never a reference to
// a missing attachment, whatever the small router model says.
export const PHOTO_DESCRIPTION_MARKER = "[Photo description:";

function matchesPlaceQuestion(normalized: string): boolean {
  return (
    PERSIAN_PLACE_PATTERN.test(normalized) ||
    WORD_PLACE_PATTERN.test(normalized) ||
    CJK_PLACE_PATTERN.test(normalized)
  );
}

export function isPlaceQuestion(text: string): boolean {
  if (text.length > PLACE_QUESTION_MAX_TOTAL_LENGTH) {
    return false;
  }

  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return (
    lines.length > 0 &&
    lines.every((line) => line.length <= PLACE_QUESTION_MAX_LINE_LENGTH) &&
    matchesPlaceQuestion(normalizeForMatching(text))
  );
}

const INSTRUCTION = [
  "You are a router. Pick the ONE label that best fits the LAST user message. Use the earlier messages only to understand short follow-ups.",
  "FRESH: needs up-to-date internet information or live data: news and current events, who currently holds an office or role, prices, exchange rates, gold, crypto, stocks, weather, sports results or schedules, product or software releases, laws or rules now in force, rankings, anything that may have changed after 2025.",
  "PLACE: asks where a specific place, business or address is, or for places near the user.",
  "TIME: asks for today's date, the weekday, the current time, or the time in another place.",
  "KNOW: a factual, educational or scientific question whose answer does not change over time and where accuracy matters: science, medicine and health facts, space, history, geography, how a technology or concept works, cooking and food science, culture, people, definitions; also requests for research, studies or sources, and requests to see a picture, photo or diagram of a thing, animal, plant, place, person or body part (also as a follow-up such as 'عکسی داری ازش').",
  "ATTACH: the LAST message only points at something the user says they sent or showed (a photo, picture, screenshot, file or voice message) and names no subject of its own, for example 'what is this?', 'what is in it?', 'look at this', 'این چیه؟', 'این عکسو ببین', and nothing like it appears in the earlier messages. A message that names ANY subject (an animal, plant, object, body part, food, place, person, event, anything), even when it asks for a 'photo', 'picture' or 'image' of it, is never ATTACH: it is KNOW. A message that contains a 'Photo description' is never ATTACH.",
  "VIDEO: asks to make, create or produce a video, film, movie, animation, cartoon, anime, clip, reel, short, trailer or video advertisement, in any language and with or without a topic, also when it points at photos the user sent (for example 'make a video from these photos'); or the LAST message is a short answer or follow-up inside such a conversation (a style, length, music, text, a topic, 'yes', 'go ahead', 'make it brighter') while the assistant is gathering details for a video or has just made one. A question ABOUT videos or films (how one was made, which film to watch, editing advice, a video file the user wants explained) is not VIDEO.",
  "CHAT: everything else: chit-chat, greetings, advice, opinions, jokes, stories, writing, editing, translation, math, programming, planning, brainstorming, business or real estate help, asking to remember something.",
  "A short follow-up ('more', 'and what else', 'دیگه', 'و چی؟') keeps the label of the topic it continues.",
  "Reply with exactly one word: FRESH, PLACE, TIME, KNOW, VIDEO, ATTACH or CHAT.",
].join("\n");

export type CapabilityAsk = (
  messages: readonly OAIMessage[],
  signal: AbortSignal,
) => Promise<string | null>;

export function buildRouterMessages(
  messages: readonly AIMessage[],
): OAIMessage[] {
  const recent = messages
    .filter((message) => message.role !== "system")
    .slice(-CONTEXT_MESSAGES);

  const transcript = recent
    .map(
      (message) =>
        `${message.role === "user" ? "User" : "Assistant"}: ${message.content.slice(0, CONTEXT_CHARS)}`,
    )
    .join("\n");

  return [
    { role: "system", content: INSTRUCTION },
    {
      role: "user",
      content: `${transcript}\n\nLabel (FRESH, PLACE, TIME, KNOW, VIDEO, ATTACH or CHAT):`,
    },
  ];
}

export function parseCapability(text: string): Capability | null {
  const match = /\b(FRESH|PLACE|TIME|KNOW|VIDEO|ATTACH|CHAT)\b/i.exec(text);

  switch (match?.[1]?.toUpperCase()) {
    case "FRESH":
      return "fresh";
    case "PLACE":
      return "place";
    case "TIME":
      return "time";
    case "KNOW":
      return "know";
    case "VIDEO":
      return "video";
    case "ATTACH":
      return "attach";
    case "CHAT":
      return "chat";
    default:
      return null;
  }
}

// The smallest configured model is tried first: this call must be fast.
export async function askGroq(
  messages: readonly OAIMessage[],
  signal: AbortSignal,
  effort: ReasoningEffort = "low",
): Promise<string | null> {
  const apiKey = groqApiKey();

  if (!apiKey) {
    return null;
  }

  const model = [...groqModels()]
    .reverse()
    .find((candidate) => cooldownLeftMs(candidate) === 0);

  if (!model) {
    return null;
  }

  const round = await requestRound(
    apiKey,
    model,
    messages,
    null,
    signal,
    effort,
  );

  if (!round.ok) {
    if (round.status === 429) {
      markCooldown(model, round.retryAfterMs);
    }

    return null;
  }

  const reader = readTurn(round.body, model);
  let step = await reader.next();

  while (!step.done) {
    step = await reader.next();
  }

  return step.value.text;
}

export async function routeCapability(
  messages: readonly AIMessage[],
  master: AbortSignal,
  ask: CapabilityAsk = askGroq,
): Promise<Capability | null> {
  if (messages.length === 0) {
    return null;
  }

  // The map tool is always forced for these; no model call is needed.
  if (isPlaceQuestion(lastUserText(messages))) {
    return "place";
  }

  // A second LLM round trip before every ordinary answer added avoidable
  // latency. Unknown/non-video requests already have a safe, tested fallback:
  // the full prompt and all non-video tools. Keep the classifier only when the
  // recent conversation actually mentions video, where its paid-tool guard is
  // important (including short follow-ups such as "make it brighter").
  if (!needsCapabilityRouter(messages)) {
    console.log(
      JSON.stringify({
        event: "capability",
        decision: null,
        ms: 0,
        route: "safe_fast_path",
      }),
    );
    return null;
  }

  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, ROUTER_TIMEOUT_MS);

  if (master.aborted) {
    controller.abort();
  } else {
    master.addEventListener("abort", stop, { once: true });
  }

  const started = Date.now();

  try {
    const text = await ask(buildRouterMessages(messages), controller.signal);
    let decision = text === null ? null : parseCapability(text);

    if (
      decision === "attach" &&
      lastUserText(messages).includes(PHOTO_DESCRIPTION_MARKER)
    ) {
      decision = "chat";
    }

    console.log(
      JSON.stringify({
        event: "capability",
        decision,
        ms: Date.now() - started,
      }),
    );

    return decision;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    master.removeEventListener("abort", stop);
  }
}
