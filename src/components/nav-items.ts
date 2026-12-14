import {
  BookOpen,
  Grid3x3,
  Home,
  Library,
  ListMusic,
  Settings,
  PanelsTopLeft,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

// Templates is not here. The page is a gallery of built-in samples with no
// table behind it (`src/lib/data/templates.ts`) — nothing on it is the
// user's — so it is not offered as a place to go until it is. The route still
// answers, for anyone holding a link.
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/tracks", label: "Tracks", icon: ListMusic },
  { href: "/session-starters", label: "Session Starters", icon: PanelsTopLeft },
  { href: "/pad-layouts", label: "Pad Layouts", icon: Grid3x3 },
  { href: "/library", label: "Library", icon: Library },
  { href: "/resources", label: "Resources", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

/**
 * Routes that belong to a nav item but don't live under its href.
 *
 * The track library absorbed the albums shelf, so an album — whether the
 * detail page or the create form — highlights Tracks. Same for the mobile
 * track detail route, which is served from `/m/[trackId]`. A starter's guided
 * run is served from `/focus/starter`, and lights up Session Starters — the
 * bottom nav's Starters tab already did, so the sidebar now agrees with it.
 */
const EXTRA_SECTION_PREFIXES: Record<string, string[]> = {
  "/tracks": ["/albums", "/m/"],
  "/session-starters": ["/focus/starter"],
};

/**
 * Pages that belong to Home. The analytics page is reached from the
 * dashboard's toolbar and widgets — it is the dashboard's full progress view
 * — so it lights up Home instead of leaving the nav with nothing selected.
 */
export const HOME_SECTION_PREFIXES = ["/analytics"];

export function isHomeSection(pathname: string) {
  return (
    pathname === "/" ||
    HOME_SECTION_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
    )
  );
}

export function isNavActive(pathname: string, href: string) {
  if (href === "/") return isHomeSection(pathname);
  if (pathname === href || pathname.startsWith(href + "/")) return true;
  return (EXTRA_SECTION_PREFIXES[href] ?? []).some((prefix) =>
    pathname.startsWith(prefix),
  );
}
