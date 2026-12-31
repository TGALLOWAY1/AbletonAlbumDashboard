import { describe, expect, it } from "vitest";
import {
  SESSION_FORM_DRAFT_MAX_AGE_MS,
  decodeSessionFormDraft,
  encodeSessionFormDraft,
  keptForAnotherForm,
  sessionFormScope,
  type SessionFormDraft,
} from "@/lib/session-form-draft";

const NOW = Date.UTC(2026, 11, 30, 18, 51, 0);
const DRAFT: SessionFormDraft = {
  trackId: "track-1",
  sessionTypeId: null,
  start: "2026-12-30T11:40",
  minutes: "130",
  progressImpact: 4,
  enjoyment: null,
  notesMd: "Resample the pad",
};

describe("sessionFormScope", () => {
  it("tells a new session on one track from one on any, and from an edit", () => {
    const onTrack = sessionFormScope({ sessionId: null, fixedTrackId: "track-1" });
    const onOther = sessionFormScope({ sessionId: null, fixedTrackId: "track-2" });
    const anywhere = sessionFormScope({ sessionId: null, fixedTrackId: null });
    const edit = sessionFormScope({ sessionId: "session-9", fixedTrackId: "track-1" });
    expect(new Set([onTrack, onOther, anywhere, edit]).size).toBe(4);
  });
});

describe("a kept session form", () => {
  const scope = sessionFormScope({ sessionId: null, fixedTrackId: "track-1" });
  const kept = encodeSessionFormDraft(scope, DRAFT, NOW);

  it("comes back exactly as it was entered", () => {
    expect(decodeSessionFormDraft(kept, scope, NOW + 20_000)).toEqual(DRAFT);
  });

  it("is only given back to the form it came from", () => {
    const other = sessionFormScope({ sessionId: null, fixedTrackId: "track-2" });
    const edit = sessionFormScope({ sessionId: "session-9", fixedTrackId: "track-1" });
    expect(decodeSessionFormDraft(kept, other, NOW)).toBeNull();
    expect(decodeSessionFormDraft(kept, edit, NOW)).toBeNull();
  });

  it("is not offered back the next day", () => {
    expect(decodeSessionFormDraft(kept, scope, NOW + SESSION_FORM_DRAFT_MAX_AGE_MS)).toEqual(DRAFT);
    expect(decodeSessionFormDraft(kept, scope, NOW + SESSION_FORM_DRAFT_MAX_AGE_MS + 1)).toBeNull();
  });

  it("is refused when it claims to come from the future", () => {
    expect(decodeSessionFormDraft(kept, scope, NOW - 1)).toBeNull();
  });

  it("is nothing when nothing was kept, or what was kept is not ours", () => {
    expect(decodeSessionFormDraft(null, scope, NOW)).toBeNull();
    expect(decodeSessionFormDraft("", scope, NOW)).toBeNull();
    expect(decodeSessionFormDraft("{not json", scope, NOW)).toBeNull();
    expect(decodeSessionFormDraft("[]", scope, NOW)).toBeNull();
    expect(decodeSessionFormDraft(JSON.stringify({ scope, keptAt: NOW }), scope, NOW)).toBeNull();
  });

  it.each([
    ["minutes that are not digits", { minutes: "1h" }],
    ["a rating that is not a number", { progressImpact: "4" }],
    ["notes that are not text", { notesMd: null }],
    ["a track that is not an id", { trackId: 7 }],
    ["a start that is missing", { start: undefined }],
  ])("is refused with %s", (_name, patch) => {
    const raw = JSON.stringify({ scope, keptAt: NOW, draft: { ...DRAFT, ...patch } });
    expect(decodeSessionFormDraft(raw, scope, NOW)).toBeNull();
  });
});

describe("keptForAnotherForm", () => {
  const mine = sessionFormScope({ sessionId: null, fixedTrackId: "track-1" });
  const theirs = sessionFormScope({ sessionId: null, fixedTrackId: "track-2" });

  it("protects what a different form set aside", () => {
    expect(keptForAnotherForm(encodeSessionFormDraft(theirs, DRAFT, NOW), mine)).toBe(true);
  });

  it("lets a form drop its own, however old", () => {
    expect(keptForAnotherForm(encodeSessionFormDraft(mine, DRAFT, 0), mine)).toBe(false);
  });

  it("lets anyone clear out what nobody can read", () => {
    expect(keptForAnotherForm(null, mine)).toBe(false);
    expect(keptForAnotherForm("{not json", mine)).toBe(false);
    expect(keptForAnotherForm("null", mine)).toBe(false);
    expect(keptForAnotherForm(JSON.stringify({ draft: DRAFT }), mine)).toBe(false);
  });
});
