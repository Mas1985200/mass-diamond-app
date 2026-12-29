// public/sw.js
// Keeps the app shell on the phone so the app opens even when the network is
// blocked or very slow. Only this site's own files are kept; calls to other
// servers (database, AI) always go to the network untouched.

// Bump on every SW logic fix: activate() purges every older cache name, which
// also heals phones that cached HTML fallback pages under /assets/* URLs.
const VERSION = "md-shell-v2";
const SLOW_MS = 4000;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== VERSION).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

function contentType(response) {
  return (response.headers.get("content-type") || "").toLowerCase();
}

// Netlify's SPA fallback answers unknown /assets/* URLs with HTTP 200 text/html.
// Caching that under a .css or .js URL breaks the whole app on next launch.
function isCacheableAsset(request, response) {
  if (!response || !response.ok) return false;

  const type = contentType(response);
  if (!type || type.includes("text/html")) return false;

  const pathname = new URL(request.url).pathname;
  if (pathname.endsWith(".css")) return type.includes("text/css");
  if (pathname.endsWith(".js") || pathname.endsWith(".mjs")) {
    return type.includes("javascript") || type.includes("ecmascript");
  }

  return true;
}

async function isValidCachedAsset(response) {
  if (!response || !response.ok) return false;
  return !contentType(response).includes("text/html");
}

// Page loads: try the network first (fresh app after every deploy), and fall
// back to the saved page when it fails or takes too long.
async function page(request) {
  const cache = await caches.open(VERSION);
  const saved = () => cache.match("/index.html");

  try {
    const fresh = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), SLOW_MS)),
    ]);

    if (fresh && fresh.ok && contentType(fresh).includes("text/html")) {
      cache.put("/index.html", fresh.clone());
      return fresh;
    }

    return (await saved()) || fresh;
  } catch {
    const old = await saved();

    if (old) return old;

    return fetch(request);
  }
}

// Built files have a new name on every change, so a saved copy is always right —
// as long as it really is an asset and not a cached HTML fallback page.
async function asset(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);

  if (hit && (await isValidCachedAsset(hit))) return hit;

  if (hit) await cache.delete(request);

  const fresh = await fetch(request);

  if (isCacheableAsset(request, fresh)) cache.put(request, fresh.clone());

  return fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request));
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(asset(request));
  }
});
