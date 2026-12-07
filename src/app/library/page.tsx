import { LibraryBrowser } from "@/components/library/library-browser";
import { loadLibrarySnapshot } from "@/lib/data/library-source";

export const dynamic = "force-dynamic";

/**
 * `?q=<text>` opens the library already searched. It is how a suggestion
 * elsewhere in the app ("already in your studio: Deep Reese") lands on the
 * preset it names rather than on the whole shelf. The search stays client
 * state from there on — the param only seeds it.
 */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const [{ loopStacks, presets, collections }, params] = await Promise.all([
    loadLibrarySnapshot(),
    searchParams,
  ]);
  const q = (Array.isArray(params.q) ? params.q[0] : params.q)?.trim().slice(0, 120) ?? "";

  return (
    <LibraryBrowser
      // Re-seeds the search when a second suggestion is followed while the
      // library is already open.
      key={q}
      initialQuery={q}
      loopStacks={loopStacks}
      presets={presets}
      collections={collections}
    />
  );
}
