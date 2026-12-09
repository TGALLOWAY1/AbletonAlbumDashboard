"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { pushPath, readNavStack, settlePop, writeNavStack } from "@/lib/nav-stack";

/**
 * Records every visited pathname into the sessionStorage-backed nav stack
 * (see src/lib/nav-stack.ts) so BackLink can tell real in-app history apart
 * from deep links. Renders nothing.
 *
 * A pathname change caused by the browser's own back or forward (Android's
 * back button, a swipe, BackLink's `router.back()`) arrives after a
 * `popstate`, and is settled as a step through history rather than appended
 * as a new visit — otherwise the stack drifts away from the real history and
 * the in-app Back arrow starts sending people in circles.
 */
export function NavigationTracker() {
  const pathname = usePathname();
  const popped = useRef<string | null>(null);

  useEffect(() => {
    const onPop = () => {
      popped.current = window.location.pathname;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!pathname) return;
    const wasPop = popped.current === pathname;
    popped.current = null;
    const stack = readNavStack();
    writeNavStack(wasPop ? settlePop(stack, pathname) : pushPath(stack, pathname));
  }, [pathname]);

  return null;
}
