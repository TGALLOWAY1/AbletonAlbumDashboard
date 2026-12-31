/**
 * What was entered in the session form ("Log past session", "Edit
 * session"), held across one reload.
 *
 * The form is a dialog, so what is typed into it lives only as long as the
 * page does. That is fine until the page cannot save because it is out of
 * date (`action-errors.ts`): the cure is a reload, and a reload empties the
 * form. So when a save fails that way the form sets its entries aside here,
 * and picks them up when it is next opened for the same thing.
 *
 * Only then. It is not a general autosave — a form that was closed has been
 * abandoned, and one that saved is done; both drop what was kept.
 */
export type SessionFormDraft = {
  trackId: string | null;
  sessionTypeId: string | null;
  /** As the `datetime-local` field holds it. */
  start: string;
  /** As typed. */
  minutes: string;
  progressImpact: number | null;
  enjoyment: number | null;
  notesMd: string;
};

const STORAGE_KEY = "finish-five.session-form-draft";

/**
 * Entries older than this are not offered back. They were kept for the
 * reload that follows a failed save, which happens within the minute; a
 * form that fills itself in with yesterday's session is a wrong session
 * waiting to be saved.
 */
export const SESSION_FORM_DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/**
 * Which form a draft belongs to: the session being edited, or a new session
 * — on one track when the form was opened from that track, on any otherwise.
 * A draft is only ever given back to the form it came from.
 */
export function sessionFormScope(input: {
  sessionId: string | null;
  fixedTrackId: string | null;
}): string {
  if (input.sessionId) return `edit:${input.sessionId}`;
  return `new:${input.fixedTrackId ?? "any"}`;
}

const nullableString = (value: unknown): value is string | null =>
  value === null || typeof value === "string";
const nullableNumber = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value));

export function encodeSessionFormDraft(
  scope: string,
  draft: SessionFormDraft,
  now: number,
): string {
  return JSON.stringify({ scope, keptAt: now, draft });
}

/**
 * Read a kept draft back. Null unless it is for this form, recent, and
 * exactly the shape above — storage can be edited by hand and may hold what
 * an older build wrote.
 */
export function decodeSessionFormDraft(
  raw: string | null | undefined,
  scope: string,
  now: number,
): SessionFormDraft | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const kept = parsed as { scope?: unknown; keptAt?: unknown; draft?: unknown };
  if (kept.scope !== scope) return null;
  if (typeof kept.keptAt !== "number" || !Number.isFinite(kept.keptAt)) return null;
  const age = now - kept.keptAt;
  if (age < 0 || age > SESSION_FORM_DRAFT_MAX_AGE_MS) return null;
  const d = kept.draft as Partial<Record<keyof SessionFormDraft, unknown>> | null;
  if (!d || typeof d !== "object") return null;
  if (
    !nullableString(d.trackId) ||
    !nullableString(d.sessionTypeId) ||
    typeof d.start !== "string" ||
    typeof d.minutes !== "string" ||
    !/^\d*$/.test(d.minutes) ||
    !nullableNumber(d.progressImpact) ||
    !nullableNumber(d.enjoyment) ||
    typeof d.notesMd !== "string"
  ) {
    return null;
  }
  return {
    trackId: d.trackId,
    sessionTypeId: d.sessionTypeId,
    start: d.start,
    minutes: d.minutes,
    progressImpact: d.progressImpact,
    enjoyment: d.enjoyment,
    notesMd: d.notesMd,
  };
}

/**
 * Set the form's entries aside. Returns whether they were kept — private
 * browsing can refuse storage, and the form must not promise what did not
 * happen.
 */
export function keepSessionFormDraft(scope: string, draft: SessionFormDraft): boolean {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      encodeSessionFormDraft(scope, draft, Date.now()),
    );
    return true;
  } catch {
    return false;
  }
}

/** The entries kept for this form, if any. Leaves them where they are. */
export function keptSessionFormDraft(scope: string): SessionFormDraft | null {
  try {
    return decodeSessionFormDraft(
      window.sessionStorage.getItem(STORAGE_KEY),
      scope,
      Date.now(),
    );
  } catch {
    return null;
  }
}

/**
 * Whether what is kept was set aside by a different form. There is one slot,
 * and closing the form for one song must not throw away what was kept for
 * another. Anything unreadable belongs to nobody and may go.
 */
export function keptForAnotherForm(raw: string | null | undefined, scope: string): boolean {
  if (!raw) return false;
  try {
    const kept = JSON.parse(raw) as { scope?: unknown } | null;
    return typeof kept?.scope === "string" && kept.scope !== scope;
  } catch {
    return false;
  }
}

/** This form saved, or was closed: nothing is being held for it any more. */
export function dropSessionFormDraft(scope: string): void {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw == null || keptForAnotherForm(raw, scope)) return;
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was kept if storage refuses; nothing to drop.
  }
}
