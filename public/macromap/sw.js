/* MacroMap-only offline shell. No project/asset database is touched here. */
const CACHE = "macromap-shell-v1";
self.addEventListener("install", () => {
  /* Updates wait until all old tabs close. */
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
const permitted = (url) =>
  url.origin === self.location.origin &&
  (url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/macromap" ||
    url.pathname === "/macromap/");
self.addEventListener("message", (event) => {
  if (event.data?.type !== "CACHE_SHELL") return;
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        const urls = [...new Set(["/macromap", ...event.data.urls])]
          .map((value) => new URL(value, self.location.origin))
          .filter(permitted);
        await Promise.all(
          urls.map(async (url) => {
            // Full document only; never cache an RSC response under the shell URL.
            const response = await fetch(url.href, {
              credentials: "same-origin",
              cache: "reload",
            });
            if (!response.ok) throw new Error("Shell file unavailable");
            await cache.put(url.href, response);
          }),
        );
        event.ports[0]?.postMessage({ ready: true });
      } catch {
        event.ports[0]?.postMessage({ ready: false });
      }
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || !permitted(url)) return;
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put("/macromap", response.clone());
          }
          return response;
        })
        .catch(async () =>
          (await caches.open(CACHE))
            .match("/macromap")
            .then((response) => response || Response.error()),
        ),
    );
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE).then(
        async (cache) =>
          (await cache.match(event.request)) ||
          fetch(event.request).then((response) => {
            if (response.ok) cache.put(event.request, response.clone());
            return response;
          }),
      ),
    );
  }
});
