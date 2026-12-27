import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildImageBody,
  classifyImageFailure,
  parseImageRequest,
} from "./core.ts";

const MODEL_FALLBACK = "@cf/bytedance/stable-diffusion-xl-lightning";
const API_BASE = "https://api.cloudflare.com/client/v4/accounts";
const MAX_BODY_BYTES = 5_000;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 30_000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 3;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

type RateDecision = { allowed: boolean; retryAfterSeconds: number };
const hits = new Map<string, number[]>();

function rateLimit(userId: string, now = Date.now()): RateDecision {
  const recent = (hits.get(userId) ?? []).filter((time) => now - time < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    hits.set(userId, recent);
    const oldest = recent[0] ?? now;
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000)) };
  }
  recent.push(now);
  hits.delete(userId);
  hits.set(userId, recent);
  if (hits.size > 2_000) {
    const oldestKey = hits.keys().next().value;
    if (oldestKey !== undefined) hits.delete(oldestKey);
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, ...extra, "Content-Type": "application/json; charset=utf-8" },
  });
}

function fail(requestId: string, status: number, code: string, message: string, retryable: boolean, extra: Record<string, string> = {}): Response {
  return json({ success: false, error: { code, message, retryable }, requestId }, status, extra);
}

async function verifiedUserId(request: Request): Promise<string | null> {
  const authorization = request.headers.get("Authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(authorization)?.[1]?.trim();
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !url || !anonKey) return null;

  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id) return null;
  return data.user.id;
}

function readProviderError(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const errors = (value as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return "";
  return errors.map((entry) => {
    if (entry && typeof entry === "object") return String((entry as { message?: unknown }).message ?? "");
    return String(entry);
  }).filter(Boolean).join("; ").slice(0, 300);
}

function mimeOfBase64(base64: string): string {
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("UklGR")) return "image/webp";
  return "image/png";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function generateImage(
  accountId: string,
  token: string,
  model: string,
  request: NonNullable<ReturnType<typeof parseImageRequest>>,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch(
    `${API_BASE}/${encodeURIComponent(accountId)}/ai/run/${model}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildImageBody(model, request)),
      signal,
    },
  );

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const failure = classifyImageFailure(response.status, readProviderError(body));
    throw Object.assign(new Error("Image provider request failed"), { failure, httpStatus: response.status });
  }

  if (contentType.startsWith("image/")) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
      throw Object.assign(new Error("Image response size is invalid"), {
        failure: { code: "BAD_IMAGE_RESPONSE", retryable: true },
        httpStatus: 502,
      });
    }
    return `data:${contentType.split(";")[0]};base64,${bytesToBase64(bytes)}`;
  }

  const body = await response.json().catch(() => null) as { success?: unknown; result?: unknown; errors?: unknown } | null;
  if (body?.success === false) {
    const failure = classifyImageFailure(response.status, readProviderError(body));
    throw Object.assign(new Error("Image provider rejected the request"), { failure, httpStatus: response.status });
  }
  const result = body?.result;
  const image = typeof result === "string"
    ? result
    : result && typeof result === "object"
      ? (result as { image?: unknown }).image
      : undefined;
  if (typeof image !== "string" || image.length < 100 || image.length > MAX_IMAGE_BYTES * 1.5) {
    throw Object.assign(new Error("Image provider returned no usable image"), {
      failure: { code: "BAD_IMAGE_RESPONSE", retryable: true },
      httpStatus: 502,
    });
  }
  if (image.startsWith("data:image/")) return image;
  return `data:${mimeOfBase64(image)};base64,${image}`;
}

Deno.serve(async (request: Request): Promise<Response> => {
  const requestId = crypto.randomUUID();

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") {
    return fail(requestId, 405, "METHOD_NOT_ALLOWED", "Only POST requests are allowed.", false);
  }

  try {
    const userId = await verifiedUserId(request);
    if (!userId) return fail(requestId, 401, "AUTH_REQUIRED", "Please sign in again.", false);

    const rate = rateLimit(userId);
    if (!rate.allowed) {
      return fail(requestId, 429, "RATE_LIMITED", "Please wait before creating another image.", true, {
        "Retry-After": String(rate.retryAfterSeconds),
      });
    }

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return fail(requestId, 413, "REQUEST_TOO_LARGE", "The image request is too large.", false);
    }

    let body: unknown;
    try { body = JSON.parse(raw); } catch {
      return fail(requestId, 400, "BAD_REQUEST", "The image request is not valid JSON.", false);
    }
    const input = parseImageRequest(body);
    if (!input) {
      return fail(requestId, 400, "BAD_REQUEST", "Enter a prompt and choose a supported image shape.", false);
    }

    const accountId = Deno.env.get("CF_ACCOUNT_ID")?.trim();
    const token = Deno.env.get("CF_AI_TOKEN")?.trim();
    const model = Deno.env.get("CF_IMAGE_MODEL")?.trim() || MODEL_FALLBACK;
    if (!accountId || !token) {
      return fail(requestId, 503, "IMAGE_ENGINE_NOT_CONFIGURED", "Image creation is not configured on this server yet.", false);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);
    try {
      const imageDataUrl = await generateImage(accountId, token, model, input, controller.signal);
      return json({ success: true, imageDataUrl, aspectRatio: input.aspectRatio, requestId });
    } catch (error) {
      const failure = (error as { failure?: { code?: string; retryable?: boolean } }).failure;
      if (controller.signal.aborted) {
        return fail(requestId, 504, "IMAGE_TIMEOUT", "The image engine took too long. Try again later.", true);
      }
      if (failure?.code === "QUOTA_EXHAUSTED") {
        return fail(requestId, 429, "IMAGE_QUOTA_EXHAUSTED", "The free image allowance is currently used up.", false);
      }
      if (failure?.code === "CONTENT_REJECTED") {
        return fail(requestId, 422, "CONTENT_REJECTED", "The image provider refused this prompt under its safety rules.", false);
      }
      if (failure?.code === "RATE_LIMITED") {
        return fail(requestId, 429, "RATE_LIMITED", "The image provider is receiving too many requests.", true);
      }
      if (failure?.code === "PROVIDER_DENIED") {
        return fail(requestId, 503, "IMAGE_PROVIDER_DENIED", "The image provider did not allow this request.", false);
      }
      console.error("image generation failed", { requestId, code: failure?.code ?? "ENGINE_ERROR" });
      return fail(requestId, 502, "IMAGE_ENGINE_FAILED", "The image could not be created. No result was generated.", failure?.retryable === true);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return fail(requestId, 500, "INTERNAL_ERROR", "Image creation failed unexpectedly.", true);
  }
});
