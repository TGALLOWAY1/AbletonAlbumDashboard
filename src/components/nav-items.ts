import {
  AudioLines,
  BarChart3,
  BookOpen,
  Calendar,
  Disc3,
  Home,
  LayoutTemplate,
  Library,
  ListMusic,
  Settings,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/albums", label: "Albums", icon: Disc3 },
  { href: "/tracks", label: "Tracks", icon: ListMusic },
  { href: "/library", label: "Library", icon: Library },
  { href: "/macromap", label: "MacroMap", icon: SlidersHorizontal },
  { href: "/samples", label: "Samples", icon: AudioLines },
  { href: "/calendar", label: "Calendar", icon: Calendar },
  { href: "/analytics", label: "Progress", icon: BarChart3 },
  { href: "/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/resources", label: "Resources", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function isNavActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}
