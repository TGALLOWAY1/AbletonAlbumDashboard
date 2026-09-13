"use client";
import { useEffect, useState } from "react";
import { Action } from "./ui";
export function OfflineStatus() {
  const [state, setState] = useState(
      "Offline shell available in production build",
    ),
    [usage, setUsage] = useState("");
  useEffect(() => {
    let canceled = false;
    navigator.storage?.estimate().then((s) => {
      if (!canceled)
        setUsage(
          `${((s.usage ?? 0) / 1048576).toFixed(1)} MB used on this origin${s.quota ? ` / ${(s.quota / 1048576).toFixed(0)} MB available quota` : ""}`,
        );
    });
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/macromap/sw.js", { scope: "/macromap" })
        .then(async (registration) => {
          const worker =
            registration.active ?? (await navigator.serviceWorker.ready).active;
          if (!worker) return;
          const channel = new MessageChannel();
          channel.port1.onmessage = (event) => {
            if (!canceled)
              setState(
                event.data.ready
                  ? "Offline shell ready"
                  : "Offline cache unavailable; keep this tab open",
              );
            channel.port1.close();
          };
          worker.postMessage(
            {
              type: "CACHE_SHELL",
              urls: performance.getEntriesByType("resource").map((e) => e.name),
            },
            [channel.port2],
          );
        })
        .catch(() => {
          if (!canceled) setState("Offline shell unavailable in this browser");
        });
    }
    return () => {
      canceled = true;
    };
  }, []);
  return (
    <details className="mm-storage">
      <summary>Local storage & offline access</summary>
      <p className="mm-help" role="status">
        {state}
        <br />
        {usage}
      </p>
      <p className="mm-help">
        Browser storage can be cleared or evicted. Keep a full ZIP backup for
        restoration. Undo history lasts for this session; screenshot bytes are
        retained for recovery.
      </p>
      <Action
        onClick={() =>
          void navigator.storage
            ?.persist?.()
            .then((granted) =>
              setUsage(
                granted
                  ? "Persistent storage granted by this browser"
                  : "Persistence not granted; full backups remain available",
              ),
            )
        }
      >
        Request persistent storage
      </Action>
    </details>
  );
}
