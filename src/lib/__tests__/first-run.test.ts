import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FOCUS_TAB_HREF, MOBILE_NAV_TABS } from "@/components/mobile/bottom-nav";
import { NAV_ITEMS } from "@/components/nav-items";
import { planSession } from "@/lib/session-planner";

// What a new library meets, and what the nav offers: a first song is pinned
// without being asked, an empty dashboard is one card, nothing in the nav or
// beside a plan points at built-in samples, and the phone's bar has Focus.

const REPO_ROOT = path.resolve(__dirname, "../../..");

function source(file: string) {
  return readFileSync(path.join(REPO_ROOT, file), "utf8");
}

/** The code alone — comments explain the rules and so name them. */
function code(file: string) {
  return source(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("a new active track is pinned while there is room", () => {
  const actions = code("src/app/actions/tracks.ts");
  const create = actions.slice(
    actions.indexOf("export async function createTrack"),
    actions.indexOf("const updateSchema"),
  );

  it("pins through setTrackPinned, so the cap and the status rule are the usual ones", () => {
    expect(create).toMatch(/if \(parsed\.status === "active"\) \{\s*try \{\s*await setTrackPinned\(data\.id, true\);/);
    // No second copy of the cap.
    expect(create).not.toContain("MAX_PINNED_TRACKS");
    expect(create).not.toContain("pinned_at");
  });

  it("cannot fail the create, and pins before leaving for the track", () => {
    expect(create).toMatch(/catch \(e\) \{\s*logSupabaseError\("\[createTrack\] auto-pin failed", e\);/);
    expect(create.indexOf("setTrackPinned(")).toBeLessThan(create.indexOf("redirect("));
    expect(create.indexOf("setTrackPinned(")).toBeGreaterThan(create.indexOf(".insert("));
  });
});

describe("the dashboard before the first song", () => {
  const page = code("src/app/page.tsx");

  it("is one card when the library is empty", () => {
    expect(page).toContain("if (!hasTrack) return <FirstSong />;");
    expect(source("src/components/dashboard/first-song.tsx")).toContain('href="/tracks/new"');
  });

  it("is never hidden by a failed read", () => {
    expect(page).toMatch(/hasAnyTrack\(\)\.catch\(\(e\) => \{\s*logSupabaseError\([^)]*\);\s*return true;/);
  });

  it("counts every track, whatever its status", () => {
    const data = code("src/lib/data/tracks.ts");
    const fn = data.slice(
      data.indexOf("export async function hasAnyTrack"),
      data.indexOf("export async function getTopPinnedTrackId"),
    );
    expect(fn).toContain('.eq("owner_id", OWNER_ID)');
    expect(fn).not.toContain("status");
    expect(fn).toContain("if (error) throw error;");
  });
});

describe("built-in sample templates are not offered as the user's own", () => {
  it("has no Templates nav item", () => {
    expect(NAV_ITEMS.map((item) => item.href)).not.toContain("/templates");
  });

  it("keeps them out of the studio's assets", () => {
    const assets = code("src/lib/data/studio-assets.ts");
    expect(assets).not.toContain("@/lib/data/templates");
    expect(assets).not.toContain("/templates/");
  });

  it("links no plan to the templates page", () => {
    for (const kind of ["create", "build", "perform"] as const) {
      const plan = planSession({ track: null, minutes: 30, kind });
      expect(plan.resources.map((r) => r.href)).not.toContain("/templates");
    }
  });
});

describe("the phone's bottom bar", () => {
  const hrefs = MOBILE_NAV_TABS.map((tab) => tab.href);
  const focus = MOBILE_NAV_TABS.find((tab) => tab.href === FOCUS_TAB_HREF);

  it("has Focus, and leaves Settings to the header's menu", () => {
    expect(hrefs).toEqual(["/", "/tracks", FOCUS_TAB_HREF, "/session-starters", "/resources"]);
    expect(hrefs).not.toContain("/settings");
    // The drawer lists NAV_ITEMS, so Settings is still one tap from the header.
    expect(NAV_ITEMS.map((item) => item.href)).toContain("/settings");
    expect(code("src/components/mobile/mobile-nav-drawer.tsx")).toContain("NAV_ITEMS");
  });

  it("lights Focus on the runner and the wrap-up, not on a starter's run", () => {
    for (const p of ["/focus/new", "/focus/log", "/focus/abc-123"]) {
      expect(focus?.match(p)).toBe(true);
    }
    for (const p of ["/focus/starter", "/focused", "/", "/tracks"]) {
      expect(focus?.match(p)).toBe(false);
    }
    const starters = MOBILE_NAV_TABS.find((tab) => tab.href === "/session-starters");
    expect(starters?.match("/focus/starter")).toBe(true);
  });

  it("lights exactly one tab on every focus page", () => {
    for (const p of ["/focus/new", "/focus/log", "/focus/starter", "/focus/abc"]) {
      expect(MOBILE_NAV_TABS.filter((tab) => tab.match(p))).toHaveLength(1);
    }
  });

  it("goes back to a running session rather than starting beside it", () => {
    const nav = code("src/components/mobile/bottom-nav.tsx");
    expect(nav).toMatch(/sessionLive\s*\? focusSessionPath\(session\)\s*: focusTrackId\s*\? `\/focus\/\$\{focusTrackId\}`\s*: FOCUS_TAB_HREF/);
    expect(nav).toContain("session.isHydrated && session.phase !== \"idle\"");
  });

  // A page that redirected was tried: the redirect replaces its history
  // entry, but the nav stack had already recorded it, and leaving the
  // wrap-up then went back one step too many.
  it("is a real destination, never a redirect", () => {
    expect(FOCUS_TAB_HREF).toBe("/focus/new");
    expect(existsSync(path.join(REPO_ROOT, "src/app/focus/page.tsx"))).toBe(false);
    expect(existsSync(path.join(REPO_ROOT, "src/app/focus/new/page.tsx"))).toBe(true);
  });

  it("learns the top of the shortlist on the server, without throwing", () => {
    const chrome = code("src/components/mobile/bottom-nav-chrome.tsx");
    expect(chrome).toMatch(/try \{\s*focusTrackId = await getTopPinnedTrackId\(\);\s*\} catch \(e\) \{/);
    expect(chrome).toContain("<MobileBottomNav focusTrackId={focusTrackId} />");
    expect(code("src/app/layout.tsx")).toContain("<MobileBottomNavChrome />");
  });
});

describe("leaving a finished page", () => {
  // `router.refresh()` straight after `router.replace()` raced it: about one
  // Discard in six stayed on a blank wrap-up page.
  it("does not refresh on top of a replace", () => {
    const nav = code("src/lib/nav-stack.ts");
    const leave = nav.slice(nav.indexOf("export function leaveFor"));
    expect(leave).toMatch(/replaceRoute\(router, currentPath, destination\);\s*\}/);
    expect(leave.match(/router\.refresh\(\)/g)).toHaveLength(1);
    expect(leave).toContain('window.addEventListener("popstate", () => router.refresh(), { once: true });');
  });
});
