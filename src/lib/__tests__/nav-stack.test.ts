import { describe, expect, it } from "vitest";
import {
  NAV_STACK_MAX,
  canonicalPath,
  parseStack,
  popCurrent,
  previousPath,
  pushPath,
  hasInAppHistory,
  replaceTop,
  samePage,
  serializeStack,
  settlePop,
  unwindTo,
} from "@/lib/nav-stack";

describe("pushPath", () => {
  it("appends a new path", () => {
    expect(pushPath([], "/")).toEqual(["/"]);
    expect(pushPath(["/"], "/tracks/abc")).toEqual(["/", "/tracks/abc"]);
  });

  it("skips consecutive duplicates (re-renders, refreshes)", () => {
    expect(pushPath(["/", "/tracks/abc"], "/tracks/abc")).toEqual([
      "/",
      "/tracks/abc",
    ]);
  });

  it("allows the same path when not consecutive (A → B → A)", () => {
    expect(pushPath(["/albums/1", "/tracks/abc"], "/albums/1")).toEqual([
      "/albums/1",
      "/tracks/abc",
      "/albums/1",
    ]);
  });

  it("treats a track's mobile address as the same entry, not a second visit", () => {
    // `/tracks/<id>` redirects to `/m/<id>` on a phone: one history entry.
    expect(pushPath(["/", "/tracks/abc"], "/m/abc")).toEqual(["/", "/m/abc"]);
  });

  it("does not mutate the input stack", () => {
    const stack = ["/"];
    pushPath(stack, "/tracks/abc");
    expect(stack).toEqual(["/"]);
  });

  it(`caps the stack at ${NAV_STACK_MAX} by dropping the oldest entries`, () => {
    let stack: string[] = [];
    for (let i = 0; i < NAV_STACK_MAX + 5; i++) {
      stack = pushPath(stack, `/page-${i}`);
    }
    expect(stack).toHaveLength(NAV_STACK_MAX);
    expect(stack[0]).toBe("/page-5"); // oldest five dropped
    expect(stack[stack.length - 1]).toBe(`/page-${NAV_STACK_MAX + 4}`);
  });
});

describe("replaceTop", () => {
  const FROM = "/resources/sound-design/abc";
  const TO = "/resources/mixing-mastering/abc";

  it("swaps the current page out instead of appending", () => {
    // A deep-linked page is the only entry; a replace navigation must leave it
    // that way, or BackLink would see history the browser doesn't have.
    expect(replaceTop([FROM], FROM, TO)).toEqual([TO]);
    expect(hasInAppHistory(replaceTop([FROM], FROM, TO))).toBe(false);
  });

  it("keeps everything below the top", () => {
    expect(replaceTop(["/resources", FROM], FROM, TO)).toEqual([
      "/resources",
      TO,
    ]);
  });

  it("dedupes when the replacement is the entry underneath", () => {
    expect(replaceTop(["/resources", FROM], FROM, "/resources")).toEqual([
      "/resources",
    ]);
  });

  it("falls back to a push when the top isn't the page being replaced", () => {
    expect(replaceTop(["/resources"], FROM, TO)).toEqual(["/resources", TO]);
    expect(replaceTop([], FROM, TO)).toEqual([TO]);
  });

  it("leaves the tracker's follow-up push a no-op", () => {
    // NavigationTracker pushes the destination once the pathname changes;
    // consecutive-duplicate dedupe is what keeps that from re-growing the stack.
    const replaced = replaceTop([FROM], FROM, TO);
    expect(pushPath(replaced, TO)).toEqual(replaced);
  });
});

describe("hasInAppHistory", () => {
  it("is false for an empty or single-entry stack", () => {
    expect(hasInAppHistory([])).toBe(false);
    expect(hasInAppHistory(["/tracks/abc"])).toBe(false);
  });

  it("is true once a second page has been visited", () => {
    expect(hasInAppHistory(["/", "/tracks/abc"])).toBe(true);
  });
});

describe("previousPath", () => {
  it("returns null for an empty stack", () => {
    expect(previousPath([], "/tracks/abc")).toBeNull();
  });

  it("returns null when the only entry is the current page (deep link)", () => {
    expect(previousPath(["/tracks/abc"], "/tracks/abc")).toBeNull();
  });

  it("returns the entry below the top when the tracker already pushed the current page", () => {
    expect(previousPath(["/albums/1", "/tracks/abc"], "/tracks/abc")).toBe(
      "/albums/1",
    );
  });

  it("returns the top when the tracker has not pushed the current page yet", () => {
    expect(previousPath(["/albums/1"], "/tracks/abc")).toBe("/albums/1");
  });
});

describe("popCurrent", () => {
  it("removes a trailing current path", () => {
    expect(popCurrent(["/albums/1", "/tracks/abc"], "/tracks/abc")).toEqual([
      "/albums/1",
    ]);
  });

  it("is a no-op when the top is not the current path", () => {
    expect(popCurrent(["/albums/1"], "/tracks/abc")).toEqual(["/albums/1"]);
    expect(popCurrent([], "/tracks/abc")).toEqual([]);
  });
});

describe("parseStack / serializeStack", () => {
  it("round-trips a stack", () => {
    const stack = ["/", "/tracks/abc"];
    expect(parseStack(serializeStack(stack))).toEqual(stack);
  });

  it("returns [] for null or empty input", () => {
    expect(parseStack(null)).toEqual([]);
    expect(parseStack("")).toEqual([]);
  });

  it("returns [] for garbage JSON", () => {
    expect(parseStack("{not json")).toEqual([]);
    expect(parseStack("undefined")).toEqual([]);
  });

  it("returns [] for valid JSON that is not an array", () => {
    expect(parseStack('{"a":1}')).toEqual([]);
    expect(parseStack('"just a string"')).toEqual([]);
  });

  it("drops non-string entries from an array", () => {
    expect(parseStack('["/", 42, null, "/tracks/abc"]')).toEqual([
      "/",
      "/tracks/abc",
    ]);
  });
});

describe("canonicalPath / samePage", () => {
  it("drops the query and fragment", () => {
    expect(canonicalPath("/m/abc?pane=log#history")).toBe("/tracks/abc");
    expect(canonicalPath("/focus/new?type=1")).toBe("/focus/new");
  });

  it("folds a track's mobile address into its desktop one, and nothing else", () => {
    expect(samePage("/m/abc", "/tracks/abc")).toBe(true);
    expect(samePage("/m/abc", "/tracks/abc/listen")).toBe(false);
    expect(samePage("/m/abc", "/tracks/xyz")).toBe(false);
  });
});

describe("settlePop", () => {
  it("takes the top off when the browser stepped back onto the entry below", () => {
    // A → B → C, then the phone's back gesture to B. Recording that as a
    // visit ([A, B, C, B]) is what made the in-app Back aim at C next.
    expect(settlePop(["/a", "/b", "/c"], "/b")).toEqual(["/a", "/b"]);
  });

  it("is a no-op when BackLink already popped the page it left", () => {
    expect(settlePop(["/a", "/b"], "/b")).toEqual(["/a", "/b"]);
  });

  it("records a forward step as a visit", () => {
    expect(settlePop(["/a", "/b"], "/c")).toEqual(["/a", "/b", "/c"]);
  });

  it("matches a track under either address", () => {
    expect(settlePop(["/tracks", "/m/abc", "/focus/abc"], "/m/abc")).toEqual([
      "/tracks",
      "/m/abc",
    ]);
  });
});

describe("unwindTo", () => {
  it("goes back through the session to the track it was started from", () => {
    // The timer replaced itself with the log, so the track is one step back.
    expect(unwindTo(["/tracks", "/m/abc", "/focus/log"], "/focus/log", "/tracks/abc")).toBe(1);
    expect(unwindTo(["/m/abc", "/focus/abc", "/focus/log"], "/focus/log", "/tracks/abc")).toBe(2);
  });

  it("passes pages inside the destination on the way to it", () => {
    // gallery → starter → running starter → wrap-up: back to the gallery.
    expect(
      unwindTo(
        ["/session-starters", "/session-starters/s1", "/focus/starter", "/focus/log"],
        "/focus/log",
        "/session-starters",
      ),
    ).toBe(3);
  });

  it("will not rewind past somewhere the user went on their own", () => {
    expect(unwindTo(["/m/abc", "/library", "/focus/log"], "/focus/log", "/tracks/abc")).toBeNull();
    // Everything is "inside" Home, so that rule does not apply to it.
    expect(unwindTo(["/", "/tracks", "/focus/log"], "/focus/log", "/")).toBeNull();
  });

  it("is null for a deep link or a stack out of step with the page", () => {
    expect(unwindTo(["/focus/log"], "/focus/log", "/")).toBeNull();
    expect(unwindTo(["/", "/tracks"], "/focus/log", "/")).toBeNull();
  });
});
