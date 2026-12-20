// supabase/functions/transcribe/index.ts
import { createRateLimiter, createReplayGuard } from "./usage.ts";
import { preservesProtectedTokens } from "../_shared/transcriptQuality.ts";

const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";

const DEFAULT_MODEL = "whisper-large-v3";
const DEFAULT_FIX_MODEL = "llama-3.3-70b-versatile";
const FALLBACK_FIX_MODEL = "llama-3.1-8b-instant";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MIN_AUDIO_BYTES = 800;
const AUTH_TIMEOUT_MS = 6_000;
const TRANSCRIBE_TIMEOUT_MS = 25_000;
const LANGUAGE_PATTERN = /^(?:[a-z]{2,3}|auto)$/;

const DEFAULT_MAX_PER_MINUTE = 15;
const RATE_WINDOW_MS = 60_000;
const REPLAY_TTL_MS = 120_000;
const REPLAY_MAX_ENTRIES = 200;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const MAX_TEXT_CHARS = 4_000;
const MAX_CONTEXT_CHARS = 240;

const FIX_ATTEMPT_TIMEOUT_MS = 8_000;
const FIX_TOTAL_BUDGET_MS = 12_000;
const FIX_MIN_ATTEMPT_MS = 1_500;
const FIX_MIN_CHARS = 3;
const FIX_MAX_CHARS = 1_200;
const FIX_MAX_OUTPUT_TOKENS = 2_500;

const HALLUCINATION_PHRASES = [
  "thank you for watching", "subscribe to my channel", "please subscribe",
  "amara.org", "subtitles by", "transcribed by", "thanks for watching",
  "شاد باشید و پیروز", "ممنون از تماشای شما", "لطفا سابسکرایب کنید", "زیرنویس توسط",
];

function isHallucination(text: string): boolean {
  const lower = text.toLowerCase();
  return HALLUCINATION_PHRASES.some((phrase) => lower.includes(phrase) && text.length < 50);
}

function normalizeWhisperLanguage(value: string): string {
  const language = value.trim().toLowerCase();
  const names: Record<string, string> = {
    persian: "fa", farsi: "fa", arabic: "ar", english: "en",
    chinese: "zh", hindi: "hi", turkish: "tr", french: "fr",
    german: "de", spanish: "es", russian: "ru", dutch: "nl",
    japanese: "ja", korean: "ko",
  };
  return names[language] ?? language;
}

function preprocessPersian(text: string, lang: string): string {
  if (lang !== "fa") return text;
  return text
    .replace(/\u064A/g, "\u06CC") // ي → ی
    .replace(/\u0643/g, "\u06A9") // ك → ک
    .replace(/\u0629/g, "\u0647") // ة → ه
    .replace(/\u0623|\u0625|\u0622/g, "\u0627") // أ إ آ → ا
    .replace(/\u0640/g, ""); // remove tatweel
}

// Conservative prompt: preserve the words the speaker actually said.
const FIX_INSTRUCTION = [
  "You are a conservative native Persian (Farsi) speech-transcription editor. You receive a raw Whisper transcript of colloquial Iranian Persian.",
  "Correct only clear spelling mistakes, Persian/Arabic character variants, obvious acoustic word recognition errors, spacing, and punctuation.",
  "Do not rewrite the sentence to sound more elegant. Preserve the speaker's exact wording, grammar, tone, intent, and level of formality.",
  "Use the supplied conversation context only to disambiguate a word that is already supported by the transcript. Never add facts or words from context.",
  "Never translate, summarize, complete a sentence, or infer missing speech.",
  "Preserve every number, date, time, amount, phone number, Latin-script word, brand, product name, URL, and email exactly as written.",
  "If two words are plausible or the correction is not strongly supported, keep the raw wording unchanged.",
  "Use Persian letters ی and ک, natural half-spaces, and minimal punctuation.",
  "Output only the corrected text. Do not explain the edits.",
].join("\n");

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ErrorCode = "AUTH_REQUIRED" | "METHOD_NOT_ALLOWED" | "BAD_REQUEST" | "AUDIO_TOO_LARGE" | "AUDIO_TOO_SHORT" | "UNSUPPORTED_AUDIO" | "RATE_LIMITED" | "PROVIDER_ERROR" | "TIMEOUT" | "INTERNAL_ERROR";

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", ...extra } });
}

function fail(requestId: string, status: number, code: ErrorCode, message: string, retryable: boolean, extra: Record<string, string> = {}): Response {
  return json({ success: false, error: { code, message, retryable }, requestId }, status, extra);
}

function describeError(error: unknown): string { return error instanceof Error ? error.message : String(error); }
function clean(value: string): string { return value.replace(/\s+/g, " ").trim(); }
function readContext(value: FormDataEntryValue | null): string { return typeof value === "string" ? clean(value).slice(-MAX_CONTEXT_CHARS) : ""; }

async function signedInUserId(request: Request): Promise<string | null> {
  const header = request.headers.get("Authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !url || !anonKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: anonKey }, signal: controller.signal });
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
  upstream.append("temperature", "0");
  if (forcedLanguage) upstream.append("language", forcedLanguage);
  if (hint) upstream.append("prompt", hint);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);

  try {
    const response = await fetch(GROQ_TRANSCRIBE_URL, { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: upstream, signal: controller.signal });
    return { kind: "response", response };
  } catch (error) {
    return controller.signal.aborted ? { kind: "timeout" } : { kind: "network", detail: describeError(error).slice(0, 200) };
  } finally { clearTimeout(timer); }
}

interface Heard { readonly text: string; readonly total: number; readonly kept: number; readonly dropped: number; readonly language: string; }
function numberOr(value: unknown, fallback: number): number { return typeof value === "number" && Number.isFinite(value) ? value : fallback; }
function emptyHeard(language: string): Heard { return { text: "", total: 0, kept: 0, dropped: 0, language }; }

function readTranscript(result: unknown, expectedLang: string): Heard {
  if (typeof result !== "object" || result === null) return emptyHeard(expectedLang);
  const record = result as { text?: unknown; segments?: unknown; language?: unknown };
  const language = typeof record.language === "string" ? record.language.trim().toLowerCase().slice(0, 40) : expectedLang;
  const whole = typeof record.text === "string" ? clean(record.text).slice(0, MAX_TEXT_CHARS) : "";
  const raw = Array.isArray(record.segments) ? record.segments : [];

  if (raw.length === 0) return { ...emptyHeard(language), text: whole };

  const pieces: string[] = [];
  let dropped = 0;

  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const segment = item as Record<string, unknown>;
    const noSpeech = numberOr(segment.no_speech_prob, 0);
    const logprob = numberOr(segment.avg_logprob, 0);
    const compression = numberOr(segment.compression_ratio, 0);

    const silent = noSpeech > 0.7 && logprob < -0.8;
    const looping = compression > 2.5;
    if (silent || looping) { dropped += 1; continue; }

    const text = typeof segment.text === "string" ? clean(segment.text) : "";
    if (text) pieces.push(text);
  }

  const finalText = clean(pieces.join(" ")).slice(0, MAX_TEXT_CHARS);
  if (isHallucination(finalText)) return { text: "", total: raw.length, kept: 0, dropped: raw.length, language };

  return { text: finalText, total: raw.length, kept: pieces.length, dropped, language };
}

type Step = { readonly ok: true; readonly heard: Heard } | { readonly ok: false; readonly response: Response };

async function listen(requestId: string, apiKey: string, audio: File, fileName: string, model: string, forcedLanguage: string, hint: string): Promise<Step> {
  const outcome = await callWhisper(apiKey, audio, fileName, model, forcedLanguage, hint);

  if (outcome.kind === "timeout") return { ok: false, response: fail(requestId, 504, "TIMEOUT", "The speech service took too long.", true) };
  if (outcome.kind === "network") return { ok: false, response: fail(requestId, 502, "PROVIDER_ERROR", "The speech service could not be reached.", true) };

  const response = outcome.response;
  if (response.status === 429) {
    const wait = Number(response.headers.get("retry-after") ?? "");
    const seconds = Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : 10;
    return { ok: false, response: fail(requestId, 429, "RATE_LIMITED", "Too many voice requests. Try again shortly.", true, { "Retry-After": String(seconds) }) };
  }
  if (!response.ok) {
    const badInput = response.status === 400 || response.status === 413 || response.status === 415;
    return { ok: false, response: badInput ? fail(requestId, 422, "UNSUPPORTED_AUDIO", "The recording could not be read.", false) : fail(requestId, 502, "PROVIDER_ERROR", "The speech service failed.", true) };
  }

  return { ok: true, heard: readTranscript(await response.json().catch(() => null), forcedLanguage) };
}

interface Repaired { readonly text: string; readonly fixed: boolean; readonly model: string; }
function unchanged(text: string, model: string): Repaired { return { text, fixed: false, model }; }

function fixModels(): string[] {
  const configured = Deno.env.get("GROQ_STT_FIX_MODEL")?.trim() ?? "";
  if (configured.toLowerCase() === "off") return [];
  const primary = configured || DEFAULT_FIX_MODEL;
  return primary === FALLBACK_FIX_MODEL ? [primary] : [primary, FALLBACK_FIX_MODEL];
}

type FixAnswer = { readonly kind: "answer"; readonly text: string } | { readonly kind: "failed" };

async function askFixModel(model: string, raw: string, context: string, apiKey: string, timeoutMs: number): Promise<FixAnswer> {
  const body: Record<string, unknown> = {
    model, temperature: 0,
    max_completion_tokens: FIX_MAX_OUTPUT_TOKENS,
    messages: [{ role: "system", content: FIX_INSTRUCTION }, { role: "user", content: `${context ? `<conversation_context>${context}</conversation_context>\n` : ""}<transcript>${raw}</transcript>` }],
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(GROQ_CHAT_URL, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal });
    if (!response.ok) return { kind: "failed" };

    const result: unknown = await response.json().catch(() => null);
    const choices = typeof result === "object" && result !== null && Array.isArray((result as { choices?: unknown }).choices) ? (result as { choices: unknown[] }).choices : [];
    const first: unknown = choices[0];
    const message = typeof first === "object" && first !== null ? (first as { message?: unknown }).message : null;
    const content = typeof message === "object" && message !== null && typeof (message as { content?: unknown }).content === "string" ? (message as { content: string }).content : "";

    const candidate = clean(content.replace(/<think>[\s\S]*?<\/think>/gi, " ").replace(/<think>[\s\S]*$/i, " ").replace(/<\/?(?:transcript|context)>/gi, " ").replace(/^["'`«»“”]+|["'`«»“”]+$/g, "")).slice(0, MAX_TEXT_CHARS);
    return candidate ? { kind: "answer", text: candidate } : { kind: "failed" };
  } catch { return { kind: "failed" }; } finally { clearTimeout(timer); }
}

async function repairTranscript(raw: string, apiKey: string, context: string): Promise<Repaired> {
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

    if (!preservesProtectedTokens(raw, answer.text)) continue;

    return { text: answer.text, fixed: answer.text !== raw, model };
  }

  return unchanged(raw, lastModel);
}

interface Snapshot { readonly status: number; readonly body: string; readonly retryAfter: string; }
async function snapshotOf(response: Response): Promise<Snapshot> { return { status: response.status, body: await response.text(), retryAfter: response.headers.get("Retry-After") ?? "" }; }
function respond(snapshot: Snapshot): Response {
  return new Response(snapshot.body, { status: snapshot.status, headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", ...(snapshot.retryAfter ? { "Retry-After": snapshot.retryAfter } : {}) } });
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
  const model = Deno.env.get("GROQ_STT_MODEL")?.trim() || DEFAULT_MODEL;
  const forcedLang = expected === "auto" ? "" : expected;
  const prompt = forcedLang === "fa"
    ? [
      "گفتار فارسی محاوره‌ای ایران است؛ متن را دقیق و بدون بازنویسی پیاده کن.",
      "به تفاوت آواهای پایانی و شناسه‌های فعل، مثل «بدی» و «بدیم»، دقت کن.",
      ...(context ? [`زمینهٔ گفت‌وگو فقط برای تشخیص واژه‌ها و نام‌هاست؛ آن را به متن اضافه نکن: ${context}`] : []),
    ].filter(Boolean).join(" ")
    : forcedLang ? "This is conversational speech. Transcribe it verbatim." : "";

  const first = await listen(requestId, apiKey, audio, name, model, forcedLang, prompt);
  if (!first.ok) return await snapshotOf(first.response);

  const detectedLanguage = normalizeWhisperLanguage(first.heard.language);
  const transcriptLanguage = forcedLang || detectedLanguage;
  let heardText = first.heard.text;
  heardText = preprocessPersian(heardText, transcriptLanguage);

  const repaired = transcriptLanguage === "fa" && heardText ? await repairTranscript(heardText, apiKey, context) : unchanged(heardText, "none");

  return await snapshotOf(json({ success: true, text: repaired.text, corrected: repaired.fixed, language: transcriptLanguage, requestId }));
}

Deno.serve(async (request: Request): Promise<Response> => {
  const requestId = crypto.randomUUID();
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return fail(requestId, 405, "METHOD_NOT_ALLOWED", "Only POST is allowed.", false);

  try {
    const userId = await signedInUserId(request);
    if (!userId) return fail(requestId, 401, "AUTH_REQUIRED", "Sign in is required.", false);

    const apiKey = Deno.env.get("GROQ_API_KEY")?.trim();
    if (!apiKey) return fail(requestId, 500, "INTERNAL_ERROR", "Speech service is not configured.", false);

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
    if (!expected) return fail(requestId, 400, "BAD_REQUEST", "A valid transcription language is required.", false);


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
    return fail(requestId, 500, "INTERNAL_ERROR", "Something went wrong.", true);
  }
});
