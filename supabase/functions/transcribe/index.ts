// supabase/functions/transcribe/index.ts
import { createRateLimiter, createReplayGuard } from "./usage.ts";

const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";

// Best accuracy model available for free
const DEFAULT_MODEL = "whisper-large-v3";
// Conservative repair model (doesn't over-correct)
const DEFAULT_FIX_MODEL = "openai/gpt-oss-120b";
const FALLBACK_FIX_MODEL = "openai/gpt-oss-20b";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MIN_AUDIO_BYTES = 800;
const AUTH_TIMEOUT_MS = 6_000;
const TRANSCRIBE_TIMEOUT_MS = 25_000;
const LANGUAGE_PATTERN = /^[a-z]{2,3}$/;

const DEFAULT_MAX_PER_MINUTE = 15;
const RATE_WINDOW_MS = 60_000;
const REPLAY_TTL_MS = 120_000;
const REPLAY_MAX_ENTRIES = 200;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const MAX_TEXT_CHARS = 4_000;

const MAX_CONTEXT_CHARS = 600;
const ECHO_MIN_CHARS = 12;

const NO_SPEECH_PROBABILITY = 0.6;
const LOW_AVERAGE_LOGPROB = -1;
const MAX_COMPRESSION_RATIO = 2.4;
const NO_QUALITY = -10;

const FIX_ATTEMPT_TIMEOUT_MS = 8_000;
const FIX_TOTAL_BUDGET_MS = 12_000;
const FIX_MIN_ATTEMPT_MS = 1_500;
const FIX_MIN_CHARS = 3;
const FIX_MAX_CHARS = 1_200;
const FIX_MAX_CHANGE = 0.55; // Allow more changes for spelling corrections
const FIX_MAX_OUTPUT_TOKENS = 2_500;

// STRONGER PROMPT specifically for Persian and multilingual accuracy
const FIX_INSTRUCTION = [
  "You are an expert speech-to-text corrector. The text inside <transcript> is what a person said.",
  "Your job is to fix ALL recognition mistakes and spelling errors, but keep the EXACT meaning and language.",
  "",
  "FIX THESE ISSUES:",
  "1. Persian: Fix Arabic letters (ي → ی, ك → ک, ة → ه).",
  "2. Persian: Add correct half-spaces (e.g., 'میخوام' → 'می‌خوام', 'کتابها' → 'کتاب‌ها').",
  "3. Persian: Use correct Persian punctuation (، and .).",
  "4. All languages: Fix spelling mistakes (compare phonetically - 'دنیا' vs 'دونیا', 'خونواده' vs 'خانواده').",
  "5. All languages: Add proper punctuation and capitalization.",
  "",
  "KEEP UNCHANGED:",
  "- Colloquial/informal speech (never make it formal).",
  "- Word order and sentence structure.",
  "- Numbers written as digits (like '2' not 'two').",
  "",
  "An optional <context> has previous messages. Use it ONLY to find the correct spelling of names or technical terms. Never copy sentences from it.",
  "Output ONLY the corrected text, nothing else.",
].join("\n");

// PRE-PROCESSING: Fix the most common Whisper errors for Persian before sending to repair
function preprocessPersian(text: string, lang: string): string {
  if (lang !== "fa") return text;
  return text
    .replace(/\u064A/g, "\u06CC") // ي → ی
    .replace(/\u0643/g, "\u06A9") // ك → ک
    .replace(/\u0629/g, "\u0647") // ة → ه
    .replace(/\u0623|\u0625|\u0622/g, "\u0627") // أ إ آ → ا
    .replace(/\u0640/g, ""); // remove tatweel
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ErrorCode = "AUTH_REQUIRED" | "METHOD_NOT_ALLOWED" | "BAD_REQUEST" | "AUDIO_TOO_LARGE" | "AUDIO_TOO_SHORT" | "UNSUPPORTED_AUDIO" | "RATE_LIMITED" | "PROVIDER_ERROR" | "TIMEOUT" | "INTERNAL_ERROR";

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

function fail(requestId: string, status: number, code: ErrorCode, message: string, retryable: boolean, extra: Record<string, string> = {}): Response {
  return json({ success: false, error: { code, message, retryable }, requestId }, status, extra);
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function tail(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(-max);
  const space = cut.search(/\s/);
  return space >= 0 && space < cut.length - 1 ? cut.slice(space + 1) : cut;
}

function readContext(value: FormDataEntryValue | null): string {
  if (typeof value !== "string") return "";
  return tail(clean(value.replace(/[<>]/g, " ")), MAX_CONTEXT_CHARS);
}

function echoesHint(text: string, hint: string): boolean {
  const heard = clean(text);
  return hint.length > 0 && heard.length >= ECHO_MIN_CHARS && hint.includes(heard);
}

function expectedLanguageName(code: string): string {
  try {
    return (new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? "").toLowerCase();
  } catch { return ""; }
}

function isExpectedLanguage(detected: string, code: string): boolean {
  if (!detected) return false;
  return detected === code || detected === expectedLanguageName(code);
}

async function signedInUserId(request: Request): Promise<string | null> {
  const header = request.headers.get("Authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !url || !anonKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const user: unknown = await response.json().catch(() => null);
    const id = typeof user === "object" && user !== null ? (user as { id?: unknown }).id : null;
    return typeof id === "string" && id.length > 0 ? id : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

function fileNameFor(mime: string): string | null {
  const type = mime.toLowerCase().split(";")[0]?.trim() ?? "";
  if (type === "audio/webm" || type === "video/webm") return "audio.webm";
  if (type === "audio/mp4" || type === "video/mp4" || type === "audio/x-m4a" || type === "audio/m4a") return "audio.m4a";
  if (type === "audio/ogg" || type === "application/ogg") return "audio.ogg";
  if (type === "audio/mpeg" || type === "audio/mp3") return "audio.mp3";
  if (type === "audio/wav" || type === "audio/x-wav" || type === "audio/wave") return "audio.wav";
  return null;
}

type WhisperOutcome = { readonly kind: "response"; readonly response: Response } | { readonly kind: "timeout" } | { readonly kind: "network"; readonly detail: string };

async function callWhisper(apiKey: string, audio: File, fileName: string, model: string, forcedLanguage: string, hint: string): Promise<WhisperOutcome> {
  const upstream = new FormData();
  upstream.append("file", new File([audio], fileName, { type: audio.type }));
  upstream.append("model", model);
  upstream.append("response_format", "verbose_json");
  upstream.append("temperature", "0"); // 0 = precision

  if (forcedLanguage) upstream.append("language", forcedLanguage);
  if (hint) upstream.append("prompt", hint);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);

  try {
    const response = await fetch(GROQ_TRANSCRIBE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: upstream,
      signal: controller.signal,
    });
    return { kind: "response", response };
  } catch (error) {
    return controller.signal.aborted ? { kind: "timeout" } : { kind: "network", detail: describeError(error).slice(0, 200) };
  } finally { clearTimeout(timer); }
}

interface Heard {
  readonly text: string;
  readonly total: number;
  readonly kept: number;
  readonly dropped: number;
  readonly maxNoSpeech: number;
  readonly lastNoSpeech: number;
  readonly lastLogprob: number;
  readonly language: string;
  readonly quality: number;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function round2(value: number): number { return Math.round(value * 100) / 100; }

function emptyHeard(language: string): Heard {
  return { text: "", total: 0, kept: 0, dropped: 0, maxNoSpeech: 0, lastNoSpeech: 0, lastLogprob: 0, language, quality: NO_QUALITY };
}

function readTranscript(result: unknown): Heard {
  if (typeof result !== "object" || result === null) return emptyHeard("");

  const record = result as { text?: unknown; segments?: unknown; language?: unknown };
  const language = typeof record.language === "string" ? record.language.trim().toLowerCase().slice(0, 40) : "";
  const whole = typeof record.text === "string" ? clean(record.text).slice(0, MAX_TEXT_CHARS) : "";
  const raw = Array.isArray(record.segments) ? record.segments : [];

  if (raw.length === 0) return { ...emptyHeard(language), text: whole, quality: whole ? 0 : NO_QUALITY };

  const pieces: string[] = [];
  let maxNoSpeech = 0; let dropped = 0; let lastNoSpeech = 0; let lastLogprob = 0; let weightedLogprob = 0; let weight = 0;

  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;

    const segment = item as Record<string, unknown>;
    const noSpeech = numberOr(segment.no_speech_prob, 0);
    const logprob = numberOr(segment.avg_logprob, 0);
    const compression = numberOr(segment.compression_ratio, 0);

    maxNoSpeech = Math.max(maxNoSpeech, noSpeech);
    lastNoSpeech = noSpeech;
    lastLogprob = logprob;

    // Less aggressive filtering - keep segments even if slightly uncertain
    const silent = noSpeech > 0.85 && logprob < -1.5;
    const looping = compression > 3.0;

    if (silent || looping) { dropped += 1; continue; }

    const text = typeof segment.text === "string" ? clean(segment.text) : "";
    if (text) {
      const size = Math.max(1, text.length);
      pieces.push(text);
      weightedLogprob += logprob * size;
      weight += size;
    }
  }

  return {
    text: clean(pieces.join(" ")).slice(0, MAX_TEXT_CHARS),
    total: raw.length, kept: pieces.length, dropped, maxNoSpeech: round2(maxNoSpeech),
    lastNoSpeech: round2(lastNoSpeech), lastLogprob: round2(lastLogprob), language,
    quality: weight > 0 ? round2(weightedLogprob / weight) : NO_QUALITY,
  };
}

type Step = { readonly ok: true; readonly heard: Heard } | { readonly ok: false; readonly response: Response };

async function listen(requestId: string, apiKey: string, audio: File, fileName: string, model: string, forcedLanguage: string, hint: string): Promise<Step> {
  let outcome = await callWhisper(apiKey, audio, fileName, model, forcedLanguage, hint);

  if (hint && outcome.kind === "response" && outcome.response.status === 400) {
    console.error(`transcribe ${requestId}: hint refused, retrying without`);
    await outcome.response.body?.cancel().catch(() => undefined);
    outcome = await callWhisper(apiKey, audio, fileName, model, forcedLanguage, "");
  }

  if (outcome.kind === "timeout") {
    console.error(`transcribe ${requestId}: speech service timed out`);
    return { ok: false, response: fail(requestId, 504, "TIMEOUT", "The speech service took too long.", true) };
  }

  if (outcome.kind === "network") {
    console.error(`transcribe ${requestId}: request failed: ${outcome.detail}`);
    return { ok: false, response: fail(requestId, 502, "PROVIDER_ERROR", "The speech service could not be reached.", true) };
  }

  const response = outcome.response;

  if (response.status === 429) {
    const wait = Number(response.headers.get("retry-after") ?? "");
    const seconds = Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : 10;
    console.error(`transcribe ${requestId}: rate limited, retry in ${seconds}s`);
    return { ok: false, response: fail(requestId, 429, "RATE_LIMITED", "Too many voice requests. Try again shortly.", true, { "Retry-After": String(seconds) }) };
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    console.error(`transcribe ${requestId}: provider status ${response.status}: ${detail}`);
    const badInput = response.status === 400 || response.status === 413 || response.status === 415;
    return { ok: false, response: badInput ? fail(requestId, 422, "UNSUPPORTED_AUDIO", "The recording could not be read.", false) : fail(requestId, 502, "PROVIDER_ERROR", "The speech service failed.", true) };
  }

  return { ok: true, heard: readTranscript(await response.json().catch(() => null)) };
}

function editRatio(a: string, b: string): number {
  const left = Array.from(a.normalize("NFC"));
  const right = Array.from(b.normalize("NFC"));
  if (left.length === 0 || right.length === 0) return left.length === right.length ? 0 : 1;

  let previous: number[] = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let i = 1; i <= left.length; i += 1) {
    const current: number[] = [i];
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost));
    }
    previous = current;
  }
  return (previous[right.length] ?? 0) / Math.max(left.length, right.length);
}

interface Repaired { readonly text: string; readonly fixed: boolean; readonly change: number; readonly model: string; }
function unchanged(text: string, model: string, change = 0): Repaired { return { text, fixed: false, change, model }; }

function fixModels(): string[] {
  const configured = Deno.env.get("GROQ_STT_FIX_MODEL")?.trim() ?? "";
  if (configured.toLowerCase() === "off") return [];
  const primary = configured || DEFAULT_FIX_MODEL;
  return primary === FALLBACK_FIX_MODEL ? [primary] : [primary, FALLBACK_FIX_MODEL];
}

type FixAnswer = { readonly kind: "answer"; readonly text: string } | { readonly kind: "failed" };

async function askFixModel(model: string, raw: string, context: string, apiKey: string, timeoutMs: number): Promise<FixAnswer> {
  const userContent = context
    ? `<context>${context}</context>\n<transcript>${raw}</transcript>`
    : `<transcript>${raw}</transcript>`;

  const body: Record<string, unknown> = {
    model,
    temperature: 0,
    max_completion_tokens: FIX_MAX_OUTPUT_TOKENS,
    messages: [
      { role: "system", content: FIX_INSTRUCTION },
      { role: "user", content: userContent },
    ],
  };

  if (model.startsWith("openai/gpt-oss")) {
    body.reasoning_effort = "medium";
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(GROQ_CHAT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`transcribe: repair step status ${response.status} (${model})`);
      return { kind: "failed" };
    }

    const result: unknown = await response.json().catch(() => null);
    const choices = typeof result === "object" && result !== null && Array.isArray((result as { choices?: unknown }).choices) ? (result as { choices: unknown[] }).choices : [];
    const first: unknown = choices[0];
    const message = typeof first === "object" && first !== null ? (first as { message?: unknown }).message : null;
    const content = typeof message === "object" && message !== null && typeof (message as { content?: unknown }).content === "string" ? (message as { content: string }).content : "";

    const candidate = clean(content.replace(/<think>[\s\S]*?<\/think>/gi, " ").replace(/<think>[\s\S]*$/i, " ").replace(/<\/?(?:transcript|context)>/gi, " ").replace(/^["'`«»“”]+|["'`«»“”]+$/g, "")).slice(0, MAX_TEXT_CHARS);

    return candidate ? { kind: "answer", text: candidate } : { kind: "failed" };
  } catch (error) {
    console.error(`transcribe: repair step failed (${model}): ${describeError(error).slice(0, 160)}`);
    return { kind: "failed" };
  } finally { clearTimeout(timer); }
}

async function repairTranscript(raw: string, context: string, apiKey: string): Promise<Repaired> {
  const models = fixModels();
  if (models.length === 0 || raw.length < FIX_MIN_CHARS || raw.length > FIX_MAX_CHARS) return unchanged(raw, "none");

  const startedAt = Date.now();
  let lastModel = models[0] ?? "none";

  for (const model of models) {
    const left = FIX_TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (left < FIX_MIN_ATTEMPT_MS) break;

    lastModel = model;
    const answer = await askFixModel(model, raw, context, apiKey, Math.min(FIX_ATTEMPT_TIMEOUT_MS, left));
    if (answer.kind === "failed") continue;

    const change = round2(editRatio(raw, answer.text));
    if (change > FIX_MAX_CHANGE) return unchanged(raw, model, change);

    return { text: answer.text, fixed: answer.text !== raw, change, model };
  }

  return unchanged(raw, lastModel);
}

interface Snapshot { readonly status: number; readonly body: string; readonly retryAfter: string; }

async function snapshotOf(response: Response): Promise<Snapshot> {
  return { status: response.status, body: await response.text(), retryAfter: response.headers.get("Retry-After") ?? "" };
}

function respond(snapshot: Snapshot): Response {
  return new Response(snapshot.body, {
    status: snapshot.status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", ...(snapshot.retryAfter ? { "Retry-After": snapshot.retryAfter } : {}) },
  });
}

function readLimit(): number {
  const configured = Number(Deno.env.get("TRANSCRIBE_MAX_PER_MINUTE") ?? "");
  return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_MAX_PER_MINUTE;
}

function readClientRequestId(value: FormDataEntryValue | null): string {
  return typeof value === "string" && REQUEST_ID_PATTERN.test(value.trim()) ? value.trim() : "";
}

const limiter = createRateLimiter(readLimit(), RATE_WINDOW_MS);
const replay = createReplayGuard<Snapshot>(REPLAY_TTL_MS, REPLAY_MAX_ENTRIES, (snapshot) => snapshot.status === 200);

async function transcribeRecording(requestId: string, apiKey: string, audio: File, name: string, expected: string, context: string): Promise<Snapshot> {
  // CRITICAL FIX: NO HINT to Whisper (it causes language confusion)
  const hint = ""; 
  const model = Deno.env.get("GROQ_STT_MODEL")?.trim() || DEFAULT_MODEL;

  // First call: auto-detect language (no forced language)
  const first = await listen(requestId, apiKey, audio, name, model, "", hint);

  if (!first.ok) return await snapshotOf(first.response);

  let heard = first.heard;
  let usedExpected = false;
  let qualityExpected: number | null = null;

  // Only force language if the expected is very confident it's different
  if (expected && first.heard.text && !isExpectedLanguage(first.heard.language, expected)) {
    // Only try the expected language if it's a high-confidence detection
    if (first.heard.quality > 0.5) {
      const second = await listen(requestId, apiKey, audio, name, model, expected, hint);
      if (second.ok) {
        qualityExpected = second.heard.quality;
        // Only prefer expected if it's noticeably better
        if (second.heard.quality > first.heard.quality + 0.5) {
          heard = second.heard;
          usedExpected = true;
        }
      }
    }
  }

  const echo = echoesHint(heard.text, hint);
  const heardText = echo ? "" : heard.text;

  // Persian pre-processing (fix Arabic chars) BEFORE repair
  const preprocessed = preprocessPersian(heardText, heard.language || expected);
  const repaired = preprocessed ? await repairTranscript(preprocessed, context, apiKey) : unchanged("", "none");

  console.log(
    JSON.stringify({
      event: "transcribe", requestId, model, bytes: audio.size, mime: audio.type.slice(0, 40),
      expected: expected || "none", detected: first.heard.language || "unknown", usedExpected,
      qualityDetected: first.heard.quality, qualityExpected, hintUsed: false,
      contextChars: context.length, echo, segments: heard.total, kept: heard.kept, dropped: heard.dropped,
      chars: repaired.text.length, repairModel: repaired.model, repaired: repaired.fixed, change: repaired.change,
    }),
  );

  return await snapshotOf(json({ success: true, text: repaired.text, corrected: repaired.fixed, requestId }));
}

Deno.serve(async (request: Request): Promise<Response> => {
  const requestId = crypto.randomUUID();

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return fail(requestId, 405, "METHOD_NOT_ALLOWED", "Only POST is allowed.", false);

  try {
    const userId = await signedInUserId(request);
    if (!userId) return fail(requestId, 401, "AUTH_REQUIRED", "Sign in is required.", false);

    const apiKey = Deno.env.get("GROQ_API_KEY")?.trim();
    if (!apiKey) {
      console.error(`transcribe ${requestId}: GROQ_API_KEY is missing`);
      return fail(requestId, 500, "INTERNAL_ERROR", "Speech service is not configured.", false);
    }

    const declared = Number(request.headers.get("Content-Length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_AUDIO_BYTES + 64 * 1024) return fail(requestId, 413, "AUDIO_TOO_LARGE", "The recording is too long.", false);

    let form: FormData;
    try { form = await request.formData(); } catch { return fail(requestId, 400, "BAD_REQUEST", "Send the recording as form data.", false); }

    const audio = form.get("audio");
    if (!(audio instanceof File)) return fail(requestId, 400, "BAD_REQUEST", "The recording is missing.", false);
    if (audio.size > MAX_AUDIO_BYTES) return fail(requestId, 413, "AUDIO_TOO_LARGE", "The recording is too long.", false);
    if (audio.size < MIN_AUDIO_BYTES) return fail(requestId, 422, "AUDIO_TOO_SHORT", "The recording is too short.", false);

    const name = fileNameFor(audio.type);
    if (!name) return fail(requestId, 415, "UNSUPPORTED_AUDIO", "This audio format is not supported.", false);

    const rawLanguage = form.get("language");
    const expected = typeof rawLanguage === "string" && LANGUAGE_PATTERN.test(rawLanguage.trim().toLowerCase()) ? rawLanguage.trim().toLowerCase() : "";

    const context = readContext(form.get("context"));
    const clientRequestId = readClientRequestId(form.get("request_id"));

    const work = async (): Promise<Snapshot> => {
      const decision = limiter.check(userId);
      if (!decision.allowed) return await snapshotOf(fail(requestId, 429, "RATE_LIMITED", "Too many voice requests. Try again shortly.", true, { "Retry-After": String(decision.retryAfterSeconds) }));
      return await transcribeRecording(requestId, apiKey, audio, name, expected, context);
    };

    const snapshot = clientRequestId ? await replay.run(`${userId}:${clientRequestId}`, work) : await work();
    return respond(snapshot);
  } catch (error) {
    console.error(`transcribe ${requestId}: failed: ${describeError(error).slice(0, 300)}`);
    return fail(requestId, 500, "INTERNAL_ERROR", "Something went wrong.", true);
  }
});
