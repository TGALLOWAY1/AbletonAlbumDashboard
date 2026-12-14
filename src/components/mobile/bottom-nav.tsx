"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Home,
  ListMusic,
  PanelsTopLeft,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { useFocusSession } from "@/components/focus-session-provider";
import { isHomeSection } from "@/components/nav-items";
import { focusSessionPath } from "@/lib/starter-run";
import { APP_CHROME } from "@/lib/layout-chrome";
import { cn } from "@/lib/utils";

export type MobileNavTab = {
  label: string;
  href: string;
  icon: LucideIcon;
  match: (pathname: string) => boolean;
};

/**
 * The one tab with no sidebar nav item. On a desktop "start working" is the
 * sidebar's Focus Mode panel; a phone has no sidebar, and the bar's fifth
 * slot used to go to Settings — a page visited a few times a year, which is
 * also in the header's menu.
 *
 * Where it goes is decided before the press, never by a redirect: the runner
 * for the top of the shortlist (`focusTrackId`, read on the server by
 * `MobileBottomNavChrome`), the track-less runner with nothing pinned, or —
 * while a session is running — straight back to that session. A `/focus`
 * page that redirected was tried first: the redirect replaces its history
 * entry but the nav stack had already recorded it, and `leaveFor` then
 * counted one step too many on the way out of the wrap-up.
 */
export const FOCUS_TAB_HREF = "/focus/new";

// Exported so the nav-consistency test can assert every mobile tab but Focus
// has a matching entry (href + label) in the sidebar's NAV_ITEMS, in the same
// order.
export const MOBILE_NAV_TABS: MobileNavTab[] = [
  {
    label: "Home",
    href: "/",
    icon: Home,
    match: isHomeSection,
  },
  {
    label: "Tracks",
    href: "/tracks",
    icon: ListMusic,
    // The mobile track detail route lives at /m/[trackId], and the library
    // absorbed the albums shelf, so both count as "Tracks" here even though
    // neither URL starts with /tracks.
    match: (p) =>
      p.startsWith("/tracks") || p.startsWith("/m/") || p.startsWith("/albums"),
  },
  {
    label: "Focus",
    href: FOCUS_TAB_HREF,
    icon: Timer,
    // A starter's guided run is a focus page by URL but belongs to Starters.
    match: (p) => p.startsWith("/focus/") && p !== "/focus/starter",
  },
  {
    label: "Session Starters",
    href: "/session-starters",
    icon: PanelsTopLeft,
    match: (p) => p.startsWith("/session-starters") || p === "/focus/starter",
  },
  {
    label: "Resources",
    href: "/resources",
    icon: BookOpen,
    match: (p) => p.startsWith("/resources"),
  },
];

export function MobileBottomNav({
  focusTrackId = null,
}: {
  /** The top of the pinned shortlist, when there is one. */
  focusTrackId?: string | null;
}) {
  const pathname = usePathname() ?? "/";
  const session = useFocusSession();
  // A session in progress is where Focus goes — its own page, wherever it
  // was started — and the tab says so.
  const sessionLive = session.isHydrated && session.phase !== "idle";
  const focusHref = sessionLive
    ? focusSessionPath(session)
    : focusTrackId
      ? `/focus/${focusTrackId}`
      : FOCUS_TAB_HREF;

  return (
    <nav
      className={cn(
        APP_CHROME.mobileBottomNav,
        "border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_6px_rgba(0,0,0,0.04)] md:hidden",
      )}
      aria-label="Primary"
    >
      {/* Columns follow the tab count rather than a hard-coded class, so
          adding or dropping a tab can't leave a gap in the bar. */}
      <ul
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${MOBILE_NAV_TABS.length}, minmax(0, 1fr))`,
        }}
      >
        {MOBILE_NAV_TABS.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          const isFocus = tab.href === FOCUS_TAB_HREF;
          return (
            <li key={tab.href} className="flex">
              <Link
                href={isFocus ? focusHref : tab.href}
                className={cn(
                  "flex flex-1 flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium",
                  active ? "text-primary" : "text-muted-foreground",
                )}
                aria-current={active ? "page" : undefined}
              >
                <span className="relative">
                  <Icon
                    className="h-5 w-5"
                    strokeWidth={active ? 2.5 : 2}
                    fill={active && tab.label === "Home" ? "currentColor" : "none"}
                  />
                  {isFocus && sessionLive && (
                    <span
                      aria-hidden
                      className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-surface"
                    />
                  )}
                </span>
                <span>{tab.label === "Session Starters" ? "Starters" : tab.label}</span>
                {isFocus && sessionLive && <span className="sr-only">, session in progress</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
