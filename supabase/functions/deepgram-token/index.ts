import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRateLimiter } from "../_shared/rateLimit.ts";

const tokenRateLimiter = createRateLimiter(6, 10 * 60 * 1000);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, ...extraHeaders, "Content-Type": "application/json" },
  });
}

function readVerifiedUserId(authorization: string): string | null {
  // Supabase must deploy this function with verify_jwt=true before this claim is trusted.
  const jwt = authorization.slice("Bearer ".length);
  const payload = jwt.split(".")[1];
  if (!payload) return null;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    const claims = JSON.parse(decoded) as { sub?: unknown };
    return typeof claims.sub === "string" && claims.sub.length > 0 ? claims.sub : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return json({ error: "UNAUTHORIZED" }, 401);
  }
  const userId = readVerifiedUserId(authorization);
  if (!userId) return json({ error: "UNAUTHORIZED" }, 401);
  const rate = tokenRateLimiter.check(userId);
  if (!rate.allowed) {
    return json({ error: "RATE_LIMITED" }, 429, { "Retry-After": String(rate.retryAfterSeconds) });
  }

  const apiKey = Deno.env.get("DEEPGRAM_API_KEY");
  if (!apiKey) {
    return json({ error: "VOICE_PROVIDER_NOT_CONFIGURED" }, 503);
  }

  const configuredRegion = (Deno.env.get("DEEPGRAM_REGION") ?? "global").toLowerCase();
  // Flux STT v1.5 multilingual is currently served on the global endpoint only.
  // Reject regional configuration rather than silently moving audio outside the requested region.
  if (configuredRegion !== "global") {
    return json({ error: "REGIONAL_ENDPOINT_UNAVAILABLE" }, 503);
  }
  const apiBase = "https://api.deepgram.com";

  try {
    const response = await fetch(`${apiBase}/v1/auth/grant`, {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl_seconds: 60 }),
    });

    if (!response.ok) {
      // Log only non-sensitive diagnostics. Never log the API key, response body, or token.
      console.error("Deepgram temporary token grant rejected", {
        status: response.status,
        requestId: response.headers.get("dg-request-id") ?? null,
      });
      return json({
        error: response.status === 401 || response.status === 403
          ? "VOICE_PROVIDER_PERMISSION_DENIED"
          : response.status === 429
            ? "VOICE_PROVIDER_RATE_LIMITED"
            : "VOICE_TOKEN_UNAVAILABLE",
      }, 502);
    }

    const result = await response.json() as { access_token?: string; expires_in?: number };
    if (!result.access_token) {
      return json({ error: "VOICE_TOKEN_UNAVAILABLE" }, 502);
    }

    return json({ token: result.access_token, expiresIn: result.expires_in ?? 60 });
  } catch {
    return json({ error: "VOICE_TOKEN_UNAVAILABLE" }, 502);
  }
});
