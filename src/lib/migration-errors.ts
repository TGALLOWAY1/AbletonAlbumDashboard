/**
 * Deploys land before migrations in this repo, so a shipped build can meet a
 * database that does not have its column yet.
 *
 * Vercel deploys on merge; migrations are applied separately with the Supabase
 * CLI (`supabase db push`) — not pasted into the dashboard by hand, which is
 * how this project ran until the history drifted out of step with the repo.
 * See the Database section of README.md. Automating the push on merge is the
 * goal and would shrink this window, but it cannot close it: the deploy and
 * the migration are still two steps.
 *
 * So reads must degrade — see `fetchTrackAlbums` in src/lib/data/tracks.ts,
 * where a missing `genre` must not cost a track its album, or
 * `fetchTaskCompletions` in src/lib/data/analytics.ts, where a missing
 * `owner_id` must not turn a real history of completed tasks into a confident
 * zero. Writes can't degrade, but they can at least say what to run instead of
 * surfacing a raw PostgREST error.
 */

/** PostgREST reports an unknown column as 42703; PGRST204 on some write paths. */
export function isMissingColumn(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "42703" || code === "PGRST204";
}

/**
 * A check constraint that is narrower than the shipped code — Postgres 23514.
 * Same root cause as a missing column, but a different symptom: the column
 * exists, so the write is well-formed right up until the row is validated.
 * Worth its own branch because the raw error is redacted by Next in production
 * builds, leaving the user with "An error occurred in the Server Components
 * render" and nothing to act on.
 */
export function isCheckViolation(error: unknown, constraint?: string): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (e?.code !== "23514") return false;
  return constraint ? (e.message ?? "").includes(constraint) : true;
}

export const MIGRATION_0021_MISSING_MESSAGE =
  "This needs supabase/migrations/0021_album_genre_track_suno.sql applied to " +
  "your Supabase project. Run it, then try again.";

export const MIGRATION_0022_MISSING_MESSAGE =
  "This needs supabase/migrations/0022_suno_status_error.sql applied to your " +
  "Supabase project — the database still only accepts the old two Suno " +
  "states. Run it, then try again.";

/** PostgREST reports an unknown *table* as 42P01; PGRST205 from its schema cache. */
export function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "42P01" || code === "PGRST205";
}

export const MIGRATION_0023_MISSING_MESSAGE =
  "This needs supabase/migrations/0023_track_finishing_steps.sql applied to " +
  "your Supabase project — the finishing checklist has nowhere to save yet. " +
  "Run it, then try again.";

/**
 * 0011 created the resources category check inline, so Postgres auto-named it
 * `resources_category_id_check`; 0026 re-adds it under the same name. Either
 * way this is the constraint a too-narrow category list violates.
 */
export const RESOURCES_CATEGORY_CONSTRAINT = "resources_category_id_check";

export const MIGRATION_0026_MISSING_MESSAGE =
  "This needs supabase/migrations/0026_resources_live_performance.sql applied " +
  "to your Supabase project — the database still only accepts the original " +
  "six resource categories. Run it, then try again.";

export const MIGRATION_0027_MISSING_MESSAGE =
  "This needs supabase/migrations/0027_track_pins.sql applied to your " +
  "Supabase project — tracks have nowhere to record a pin yet. Run it, then " +
  "try again.";

export const MIGRATION_0028_MISSING_MESSAGE =
  "This needs supabase/migrations/0028_general_tasks.sql applied to your " +
  "Supabase project — every task still has to belong to a track. Run it, " +
  "then try again.";

/**
 * 0023 created the step_key check inline, so Postgres auto-named it
 * `track_finishing_steps_step_key_check`; 0030 re-adds it under the same name
 * with the Suno workflow keys. Either way this is the constraint a too-narrow
 * step list violates.
 */
export const FINISHING_STEP_CONSTRAINT = "track_finishing_steps_step_key_check";

export const MIGRATION_0030_MISSING_MESSAGE =
  "This needs supabase/migrations/0030_suno_workflow_steps.sql applied to " +
  "your Supabase project — the database still only accepts the original " +
  "three finishing steps. Run it, then try again.";

export const MIGRATION_0031_MISSING_MESSAGE =
  "This needs supabase/migrations/0031_track_variations.sql applied to your " +
  "Supabase project — variations have nowhere to save yet. Run it, then try " +
  "again.";

export const MIGRATION_0032_MISSING_MESSAGE =
  "This needs supabase/migrations/0032_resource_tags.sql applied to your " +
  "Supabase project — resources have nowhere to record a tag yet. Run it, " +
  "then try again.";

/**
 * 0034 names its step_key check explicitly so a list narrower than
 * FINISHING_STEP_KEYS is distinguishable from any other failure — the same
 * reason 0030 re-added the finishing-steps constraint under a known name.
 */
export const STEP_NOTE_STEP_CONSTRAINT = "track_step_notes_step_key_check";

export const MIGRATION_0034_MISSING_MESSAGE =
  "This needs supabase/migrations/0034_track_step_notes.sql applied to your " +
  "Supabase project — finishing-step notes have nowhere to save yet. Run it, " +
  "then try again.";

/**
 * 0035 names its rating check explicitly, for the reason 0026 learned: an
 * auto-named constraint is indistinguishable from any other violation, so a
 * database whose column predates the check would leave the user with a generic
 * "try again" and no file to run.
 */
export const RESOURCES_RATING_CONSTRAINT = "resources_rating_check";

export const MIGRATION_0035_MISSING_MESSAGE =
  "This needs supabase/migrations/0035_resource_learning.sql applied to your " +
  "Supabase project — resources have nowhere to record a rating, a learning " +
  "or a pin yet. Run it, then try again.";

export const MIGRATION_0029_MISSING_MESSAGE =
  "This needs supabase/migrations/0029_audio_upload_mime_types.sql applied to " +
  "your Supabase project — the storage bucket still rejects this audio " +
  "format. Run it, then try again.";

/**
 * Storage rejections, which are HTTP errors from the Storage API rather than
 * PostgREST rows: no `code`, a `statusCode` string, and a message written for
 * an API client. A disallowed content type is what a bucket whose
 * `allowed_mime_types` predates 0029 returns for an AIFF or an M4A.
 */
function storageErrorText(error: unknown): string {
  const e = error as { message?: string; error?: string } | null;
  return `${e?.error ?? ""} ${e?.message ?? ""}`.toLowerCase();
}

export function isStorageMimeRejection(error: unknown): boolean {
  const text = storageErrorText(error);
  return text.includes("mime type") || text.includes("invalid_mime_type");
}

export function isStorageSizeRejection(error: unknown): boolean {
  const text = storageErrorText(error);
  return (
    text.includes("exceeded the maximum allowed size") ||
    text.includes("payload too large") ||
    text.includes("entity_too_large")
  );
}

export const MIGRATION_0036_MISSING_MESSAGE =
  "This needs supabase/migrations/0036_resource_category_order.sql applied to " +
  "your Supabase project — the category order has nowhere to save yet. Run " +
  "it, then try again.";

export const MIGRATION_0038_MISSING_MESSAGE =
  "This needs supabase/migrations/0038_dashboard_layouts.sql applied to your " +
  "Supabase project — dashboard layouts have nowhere to save yet. Run it, " +
  "then try again.";

export const MIGRATION_0039_MISSING_MESSAGE =
  "This needs supabase/migrations/0039_pad_layouts.sql applied to your " +
  "Supabase project — pad layouts have nowhere to save yet. Run it, then " +
  "try again. (Export JSON keeps a copy in the meantime.)";

export const MIGRATION_0040_MISSING_MESSAGE =
  "This needs supabase/migrations/0040_completion_foundation.sql applied to " +
  "your Supabase project — milestones, hours-remaining estimates, " +
  "arrangement sections and session hand-offs have nowhere to save yet. Run " +
  "it, then try again.";

export const MIGRATION_0041_MISSING_MESSAGE =
  "This needs supabase/migrations/0041_production_workflows.sql applied to " +
  "your Supabase project — the sound palette, reference structures and " +
  "section tasks have nowhere to save yet. Run it, then try again.";

export const MIGRATION_0042_MISSING_MESSAGE =
  "This needs supabase/migrations/0042_listen_identify.sql applied to your " +
  "Supabase project — listening observations, listens and task priority " +
  "have nowhere to save yet. Run it, then try again.";

export const MIGRATION_0043_MISSING_MESSAGE =
  "This needs supabase/migrations/0043_completion_system.sql applied to your " +
  "Supabase project — completion mode, the parking lot and the finished " +
  "date have nowhere to save yet. Run it, then try again.";

export const MIGRATION_0044_MISSING_MESSAGE =
  "This needs supabase/migrations/0044_export_checks.sql applied to your " +
  "Supabase project — the export checklist and its ticks have nowhere to " +
  "save yet. Run it, then try again.";
