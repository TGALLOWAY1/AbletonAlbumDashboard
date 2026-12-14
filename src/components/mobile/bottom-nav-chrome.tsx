import { MobileBottomNav } from "@/components/mobile/bottom-nav";
import { getTopPinnedTrackId } from "@/lib/data/tracks";
import { logSupabaseError } from "@/lib/supabase/log-error";

/**
 * The phone's bottom bar, with the one thing it needs from the database: which
 * song its Focus tab opens — the top of the pinned shortlist, the one the
 * dashboard's Current Track card and the sidebar's Focus panel are about.
 *
 * Root-layout chrome, so it never throws on a read (see `SidebarFocusPanel`):
 * a failure costs the tab its destination, and it falls back to the
 * track-less runner, where a track can still be picked.
 */
export async function MobileBottomNavChrome() {
  let focusTrackId: string | null = null;
  try {
    focusTrackId = await getTopPinnedTrackId();
  } catch (e) {
    logSupabaseError("MobileBottomNavChrome", e);
  }
  return <MobileBottomNav focusTrackId={focusTrackId} />;
}
