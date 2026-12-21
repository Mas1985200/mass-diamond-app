import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  // Supabase must deploy this function with verify_jwt=true.
  if (!request.headers.get("Authorization")?.startsWith("Bearer ")) {
    return json({ error: "UNAUTHORIZED" }, 401);
  }

  const apiKey = Deno.env.get("DEEPGRAM_API_KEY");
  if (!apiKey) {
    return json({ error: "VOICE_PROVIDER_NOT_CONFIGURED" }, 503);
  }

  const region = (Deno.env.get("DEEPGRAM_REGION") ?? "global").toLowerCase();
  const allowedRegions = new Set(["global", "us", "eu", "au", "in"]);
  if (!allowedRegions.has(region)) {
    return json({ error: "VOICE_PROVIDER_NOT_CONFIGURED" }, 503);
  }
  const host = region === "global" ? "api.deepgram.com" : `api.${region}.deepgram.com`;
  const apiBase = `https://${host}`;
  const websocketBase = `wss://${host}`;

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
      // Never return the provider response or secret-bearing headers to the client.
      return json({ error: "VOICE_TOKEN_UNAVAILABLE" }, 502);
    }

    const result = await response.json() as { access_token?: string; expires_in?: number };
    if (!result.access_token) {
      return json({ error: "VOICE_TOKEN_UNAVAILABLE" }, 502);
    }

    return json({ token: result.access_token, expiresIn: result.expires_in ?? 60, websocketBase });
  } catch {
    return json({ error: "VOICE_TOKEN_UNAVAILABLE" }, 502);
  }
});
