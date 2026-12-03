import { PadDesigner } from "@/components/pad-layout/pad-designer";
import { getPadLayouts } from "@/lib/data/pad-layouts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pad Layout Designer · Finish Five" };

/**
 * The Pad Layout Designer: plan a Push 64 Pads performance layout and read
 * off where each instrument goes in the Drum Rack. One responsive route, like
 * Library and Resources — it is not a track surface, so the desktop/mobile
 * parity rule's two routes do not apply.
 *
 * Which layout is open lives in the URL (`?layout=<id>`, `new` for one not
 * saved yet), like every other view choice in the app.
 */
export default async function PadLayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ layout?: string | string[] }>;
}) {
  const [{ layouts, status }, params] = await Promise.all([getPadLayouts(), searchParams]);
  const layout = Array.isArray(params.layout) ? params.layout[0] : params.layout;
  return <PadDesigner layouts={layouts} status={status} initialId={layout ?? null} />;
}
