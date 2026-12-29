import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type StoredResponse = { status: number; contentType: string; body: string };

function makeResponse(status: number, contentType: string, body: string) {
  const headers = new Map<string, string>([["content-type", contentType]]);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (key: string) => headers.get(key.toLowerCase()) ?? null },
    clone() {
      return makeResponse(status, contentType, body);
    },
  };
}

function loadSw(initialNetwork: Record<string, { status: number; contentType: string; body: string }>) {
  const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const stores = new Map<string, Map<string, StoredResponse>>();
  const listeners = new Map<string, (event: unknown) => void>();
  const networkCalls: string[] = [];

  const cacheFor = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };

  const caches = {
    async open(name: string) {
      const map = cacheFor(name);
      return {
        async match(key: string | { url: string }) {
          const k = typeof key === "string" ? key : key.url;
          const entry = map.get(k);
          return entry ? makeResponse(entry.status, entry.contentType, entry.body) : undefined;
        },
        async put(key: string | { url: string }, response: ReturnType<typeof makeResponse>) {
          const k = typeof key === "string" ? key : key.url;
          const stored: StoredResponse = {
            status: response.status,
            contentType: response.headers.get("content-type") ?? "",
            body: "body",
          };
          map.set(k, stored);
        },
        async delete(key: string | { url: string }) {
          return map.delete(typeof key === "string" ? key : key.url);
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };

  const fetchMock = async (request: { url: string }) => {
    networkCalls.push(request.url);
    const spec = initialNetwork[request.url];
    if (!spec) throw new Error("network down");
    return makeResponse(spec.status, spec.contentType, spec.body);
  };

  const self = {
    addEventListener(type: string, fn: (event: unknown) => void) {
      listeners.set(type, fn);
    },
    skipWaiting() {},
    clients: { async claim() {} },
    location: { origin: "https://app.example" },
  };

  const context = vm.createContext({
    self,
    caches,
    fetch: fetchMock,
    URL,
    Promise,
    setTimeout,
    Error,
  });
  vm.runInContext(code, context);

  return { listeners, stores, networkCalls, cacheFor };
}

function makeFetchEvent(url: string, mode = "no-cors") {
  const request = { url, method: "GET", mode };
  let responded: Promise<unknown> | null = null;
  return {
    request,
    respondWith(p: Promise<unknown>) {
      responded = Promise.resolve(p);
    },
    async result() {
      return responded as Promise<{ status: number; headers: { get: (k: string) => string | null } }>;
    },
  };
}

test("sw activate deletes old md-shell-v1 caches and keeps md-shell-v2", async () => {
  const env = loadSw({});
  env.cacheFor("md-shell-v1").set("x", { status: 200, contentType: "text/html", body: "poisoned" });
  env.cacheFor("md-shell-v2");
  let waited: Promise<unknown> | undefined;
  env.listeners.get("activate")!({
    waitUntil(p: Promise<unknown>) {
      waited = p;
    },
  });
  await waited;
  assert.deepEqual([...env.stores.keys()], ["md-shell-v2"]);
});

test("sw never caches 200 text/html SPA fallback responses under /assets/*.css or *.js", async () => {
  const url = "https://app.example/assets/index-OLDMISSING.css";
  const env = loadSw({ [url]: { status: 200, contentType: "text/html; charset=UTF-8", body: "<html></html>" } });

  const ev1 = makeFetchEvent(url);
  env.listeners.get("fetch")!(ev1);
  const r1 = await ev1.result();
  assert.equal(r1.status, 200);
  assert.equal(env.cacheFor("md-shell-v2").has(url), false, "HTML fallback must not be cached as asset");

  const ev2 = makeFetchEvent(url);
  env.listeners.get("fetch")!(ev2);
  await ev2.result();
  assert.equal(env.networkCalls.length, 2, "second load must hit network again, not poisoned cache");
});

test("sw caches genuine hashed JS/CSS assets and evicts already-poisoned HTML cache hits", async () => {
  const goodUrl = "https://app.example/assets/index-ABC123.js";
  const badUrl = "https://app.example/assets/index-BAD456.js";
  const env = loadSw({
    [goodUrl]: { status: 200, contentType: "application/javascript", body: "export{}" },
    [badUrl]: { status: 200, contentType: "application/javascript", body: "export{}" },
  });
  env.cacheFor("md-shell-v2").set(badUrl, { status: 200, contentType: "text/html", body: "poisoned html" });

  const ev1 = makeFetchEvent(goodUrl);
  env.listeners.get("fetch")!(ev1);
  await ev1.result();
  assert.equal(env.cacheFor("md-shell-v2").has(goodUrl), true);

  const ev2 = makeFetchEvent(goodUrl);
  env.listeners.get("fetch")!(ev2);
  await ev2.result();
  assert.equal(env.networkCalls.filter((u) => u === goodUrl).length, 1, "real asset served from cache");

  const ev3 = makeFetchEvent(badUrl);
  env.listeners.get("fetch")!(ev3);
  const r3 = await ev3.result();
  assert.equal(r3.headers.get("content-type"), "application/javascript");
  assert.equal(env.cacheFor("md-shell-v2").get(badUrl)?.contentType, "application/javascript");
});

test("sw navigation caches only text/html shell responses", async () => {
  const navUrl = "https://app.example/video";
  const env = loadSw({ [navUrl]: { status: 200, contentType: "text/html; charset=UTF-8", body: "<html>shell</html>" } });
  const ev = makeFetchEvent(navUrl, "navigate");
  env.listeners.get("fetch")!(ev);
  await ev.result();
  assert.equal(env.cacheFor("md-shell-v2").has("/index.html"), true);
});
