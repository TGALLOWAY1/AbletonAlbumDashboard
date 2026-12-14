import { describe, expect, it } from "vitest";
import { NAV_ITEMS, isNavActive } from "@/components/nav-items";
import { FOCUS_TAB_HREF, MOBILE_NAV_TABS } from "@/components/mobile/bottom-nav";

// The mobile bottom nav is a subset of the sidebar nav. Every tab it shows
// must point at a destination the sidebar also exposes, under the same label,
// so the two surfaces never drift apart (e.g. a renamed or removed page that
// only one surface picked up).
describe("mobile bottom nav ↔ sidebar nav consistency", () => {
  // Focus is the one exception: the sidebar offers it as its Focus Mode
  // panel, not as a nav item, and a phone has no sidebar.
  const SHARED_TABS = MOBILE_NAV_TABS.filter((tab) => tab.href !== FOCUS_TAB_HREF);

  it("every mobile tab but Focus has a matching href + label in NAV_ITEMS", () => {
    expect(SHARED_TABS).toHaveLength(MOBILE_NAV_TABS.length - 1);
    for (const tab of SHARED_TABS) {
      const match = NAV_ITEMS.find((item) => item.href === tab.href);
      expect(
        match,
        `mobile tab "${tab.label}" (${tab.href}) has no sidebar nav item with that href`,
      ).toBeDefined();
      expect(
        match?.label,
        `mobile tab and sidebar item for ${tab.href} disagree on the label`,
      ).toBe(tab.label);
    }
  });

  it("lists the mobile tabs in the sidebar's order", () => {
    const mobileOrder = SHARED_TABS.map((tab) => tab.href);
    const sidebarOrder = NAV_ITEMS.map((item) => item.href).filter((href) =>
      mobileOrder.includes(href),
    );
    expect(mobileOrder).toEqual(sidebarOrder);
  });

  it("has no nav entry pointing at the retired albums shelf", () => {
    expect(NAV_ITEMS.map((item) => item.href)).not.toContain("/albums");
    expect(MOBILE_NAV_TABS.map((tab) => tab.href)).not.toContain("/albums");
  });

  // /analytics is a real page again (the full progress view), but it is
  // reached from the dashboard's toolbar and widgets, not from the nav.
  it("lights up Home on the analytics page, on both surfaces", () => {
    const home = MOBILE_NAV_TABS.find((tab) => tab.href === "/");
    for (const path of ["/", "/analytics"]) {
      expect(isNavActive(path, "/")).toBe(true);
      expect(home?.match(path)).toBe(true);
    }
    for (const path of ["/tracks", "/analytics-old", "/settings"]) {
      expect(isNavActive(path, "/")).toBe(false);
      expect(home?.match(path)).toBe(false);
    }
  });

  it("keeps the analytics page out of the nav", () => {
    expect(NAV_ITEMS.map((item) => item.href)).not.toContain("/analytics");
    expect(MOBILE_NAV_TABS.map((tab) => tab.href)).not.toContain("/analytics");
  });
});

// The album routes outlived the albums nav entry: the library absorbed the
// shelf, so an album page has to light up Tracks on both surfaces or the user
// lands somewhere with nothing highlighted.
describe("album routes highlight the Tracks section", () => {
  const albumPaths = ["/albums", "/albums/alb-1", "/albums/new"];

  it.each(albumPaths)("sidebar: %s is under Tracks", (path) => {
    expect(isNavActive(path, "/tracks")).toBe(true);
  });

  it.each(albumPaths)("mobile: %s is under Tracks", (path) => {
    const tracks = MOBILE_NAV_TABS.find((tab) => tab.href === "/tracks");
    expect(tracks?.match(path)).toBe(true);
  });

  it("does not light up Tracks for unrelated sections", () => {
    for (const path of ["/library", "/analytics", "/settings", "/"]) {
      expect(isNavActive(path, "/tracks")).toBe(false);
    }
  });

  it("keeps the mobile track detail route under Tracks", () => {
    const tracks = MOBILE_NAV_TABS.find((tab) => tab.href === "/tracks");
    expect(tracks?.match("/m/track-1")).toBe(true);
    expect(isNavActive("/m/track-1", "/tracks")).toBe(true);
  });
});

// Resources is one section at three scopes — the landing page, a category and
// a single topic — so each of them has to light up the Resources tab, and only
// that tab, on both surfaces.
describe("resource routes highlight the Resources section", () => {
  const resourcePaths = [
    "/resources",
    "/resources/cat-1",
    "/resources/cat-1/res-1",
  ];

  it.each(resourcePaths)("sidebar: %s is under Resources", (path) => {
    expect(isNavActive(path, "/resources")).toBe(true);
  });

  it.each(resourcePaths)("mobile: %s lights up only Resources", (path) => {
    const lit = MOBILE_NAV_TABS.filter((tab) => tab.match(path)).map(
      (tab) => tab.href,
    );
    expect(lit).toEqual(["/resources"]);
  });
});

// A starter's guided run is served from /focus/starter, outside the section's
// href. The bottom nav's Starters tab already lit up there; the sidebar used
// to light up nothing, so the two surfaces disagreed about where you were.
describe("the starter run highlights Session Starters", () => {
  const starterPaths = ["/session-starters", "/session-starters/st-1", "/focus/starter"];

  it.each(starterPaths)("sidebar and mobile agree: %s is under Session Starters", (path) => {
    expect(isNavActive(path, "/session-starters")).toBe(true);
    const lit = MOBILE_NAV_TABS.filter((tab) => tab.match(path)).map((tab) => tab.href);
    expect(lit).toEqual(["/session-starters"]);
  });

  it("leaves the ordinary focus routes alone", () => {
    for (const path of ["/focus/new", "/focus/log", "/focus/track-1"]) {
      expect(isNavActive(path, "/session-starters")).toBe(false);
    }
  });
});
