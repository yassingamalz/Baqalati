// Keeps the till working without a connection. Everything else needs the server.
const CACHE = "till-v1";
const TILL = "/pos";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

// The page loads before this worker does, so it reports what it used.
self.addEventListener("message", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        event.data.map(async (url) => {
          if (await cache.match(url)) return;
          const response = await fetch(url);
          if (response.ok && !response.redirected) await cache.put(url, response);
        }),
      ),
    ),
  );
});

async function openTill(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(TILL);
  try {
    // On a very slow line the saved copy is better than a blank screen.
    const response = await fetch(
      request,
      saved && { signal: AbortSignal.timeout(4000) },
    );
    if (response.ok && !response.redirected) {
      await cache.put(TILL, response.clone());
    }
    return response;
  } catch {
    return saved ?? Response.error();
  }
}

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      url.pathname === TILL
        ? openTill(request)
        : fetch(request).catch(() => Response.redirect(TILL)),
    );
  } else if (
    // These names change with their content, so a saved copy is never old.
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/zxing_reader.wasm"
  ) {
    event.respondWith(fromCache(request));
  }
});
