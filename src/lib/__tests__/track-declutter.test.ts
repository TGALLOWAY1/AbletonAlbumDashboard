import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultLayout } from "@/lib/dashboard/layout";
import { WIDGET_TYPES } from "@/lib/dashboard/widgets";
import { sunoSectionSummary } from "@/lib/suno";
import { showsSunoMarker, SUNO_STATUSES } from "@/lib/types";

// A track page is for the track. These hold the rules that took the things
// that are not the track's work off its first screen: Suno folds to a row
// unless something is waiting, its marker is only drawn once it says
// something, and a phone's header is three rows rather than six.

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

describe("the Suno marker is only drawn once it says something", () => {
  it("is silent for a track that has not been near Suno", () => {
    expect(showsSunoMarker({ suno_status: "todo" })).toBe(false);
    // Rows from before the column existed, and anything unreadable.
    expect(showsSunoMarker({ suno_status: null as unknown as string })).toBe(false);
    expect(showsSunoMarker({ suno_status: "nonsense" })).toBe(false);
  });

  it("speaks for every other state", () => {
    for (const status of SUNO_STATUSES) {
      if (status === "todo") continue;
      expect(showsSunoMarker({ suno_status: status })).toBe(true);
    }
  });

  it("is checked wherever the chip is drawn outside the Suno row", () => {
    for (const file of [
      "src/components/track-card.tsx",
      "src/components/track-list-view.tsx",
      "src/components/track-gallery-view.tsx",
      "src/components/dashboard/widgets/pinned-tracks.tsx",
      "src/components/track/track-header-bar.tsx",
    ]) {
      const text = code(file);
      const chips = text.match(/<SunoStatusToggle/g)?.length ?? 0;
      expect(chips, file).toBeGreaterThan(0);
      expect(text, file).toContain("showsSunoMarker(");
    }
  });
});

describe("the track page's Suno row", () => {
  it("names an open experiment first, and marks it as waiting", () => {
    expect(
      sunoSectionSummary({
        status: "done",
        experiment: { status: "reviewing", unreviewedCount: 2 },
      }),
    ).toEqual({ text: "Experiment — 2 to review", active: true });
    expect(
      sunoSectionSummary({
        status: "todo",
        experiment: { status: "ready_to_send", unreviewedCount: 0 },
      }),
    ).toEqual({ text: "Experiment — ready to send", active: true });
  });

  it("does not call an untouched track a debt", () => {
    const summary = sunoSectionSummary({ status: "todo", experiment: null });
    expect(summary.active).toBe(false);
    expect(summary.text).not.toMatch(/not done/i);
  });

  it("reports the standing marker when there is no experiment", () => {
    expect(sunoSectionSummary({ status: "done", experiment: null })).toEqual({
      text: "Pass complete",
      active: false,
    });
    expect(sunoSectionSummary({ status: "error", experiment: null }).active).toBe(true);
  });

  it("never throws on a status it does not know", () => {
    expect(
      sunoSectionSummary({
        status: "todo",
        experiment: { status: "from-the-future", unreviewedCount: 0 },
      }),
    ).toEqual({ text: "Experiment open", active: true });
  });

  it("is the one way both track pages mount Suno", () => {
    for (const file of [
      "src/app/tracks/[id]/page.tsx",
      "src/app/m/[trackId]/page.tsx",
    ]) {
      const text = code(file);
      expect(text, file).toContain("<TrackSunoSection");
      expect(text, file).not.toContain("<SunoPanel");
      expect(text, file).not.toContain("<SunoStatusToggle");
    }
  });

  it("opens itself only for an experiment, until the user chooses", () => {
    const text = code("src/components/suno/track-suno-section.tsx");
    expect(text).toContain("choice ?? experiment !== null");
    expect(text).toContain("aria-expanded={open}");
  });
});

describe("the default dashboard", () => {
  it("leaves the Suno queue in the gallery", () => {
    const layout = defaultLayout();
    expect(layout.items.map((i) => i.type)).not.toContain("suno-queue");
    expect(layout.order).not.toContain("suno-queue");
    expect(WIDGET_TYPES).toContain("suno-queue");
  });
});

describe("the phone's track header", () => {
  const header = code("src/components/track/track-header-bar.tsx");

  it("has no row of its own for album, pin and log", () => {
    expect(header).not.toContain("TrackAlbumSelect");
    expect(header).toContain("<TrackHeaderMenu");
    // The desktop bar still draws them as buttons.
    expect(header).toContain("<PinTrackButton");
    expect(header).toContain("<ManualSessionEntry");
  });

  it("keeps the same actions behind the menu", () => {
    const menu = code("src/components/track/track-header-menu.tsx");
    expect(menu).toContain("setTrackPinned(");
    expect(menu).toContain("<SessionFormDialog");
    expect(menu).toContain("/edit`");
    // Its own trigger, and focus handed back to it when the dialog closes.
    expect(menu).toContain("<DropdownMenuTrigger asChild>");
    expect(menu).toContain("returnFocusTo=");
  });

  it("puts the status links on one row that scrolls inside itself", () => {
    const strip = code("src/components/track/track-milestone-strip.tsx");
    expect(strip).toContain("overflow-x-auto");
    expect(strip).not.toContain("grid-cols-2");
  });
});

describe("small things", () => {
  it("draws a pinned track with a pin, not a crossed-out one", () => {
    const button = code("src/components/track/pin-track-button.tsx");
    expect(button).not.toContain("PinOff");
    expect(button).toContain("fill-current");
  });

  it("uses the styled picker for the track page's two file inputs", () => {
    for (const file of [
      "src/components/track/track-log-pane.tsx",
      "src/components/suno/suno-panel.tsx",
    ]) {
      const text = code(file);
      expect(text, file).toContain("<FilePicker");
      expect(text, file).not.toContain('type="file"');
    }
  });

  it("clears the picker's value so the same file can be chosen twice", () => {
    const picker = code("src/components/ui/file-picker.tsx");
    expect(picker.indexOf("Array.from(e.target.files")).toBeGreaterThan(-1);
    expect(picker.indexOf('e.target.value = ""')).toBeGreaterThan(
      picker.indexOf("Array.from(e.target.files"),
    );
  });
});
