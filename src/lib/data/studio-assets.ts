import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { PAD_CATEGORIES, readPadLayout } from "@/lib/pad-layout/layout";
import { TEMPLATES, TEMPLATE_CATEGORY_LABELS, type TemplateCategory } from "@/lib/data/templates";
import { STARTER_CATEGORY_LABELS, type StarterCategory } from "@/lib/session-starters";
import type { SessionKind } from "@/lib/session-kinds";
import type { StudioAsset } from "@/lib/studio-assets";

/**
 * One flat list of what the studio already has — presets, loop stacks,
 * session starters, Push layouts and templates — as the light summaries the
 * matcher in `src/lib/studio-assets.ts` works on.
 *
 * **This never throws and never writes.** It feeds suggestions shown beside a
 * plan; a failed or missing shelf means that shelf offers nothing, which is
 * the honest reading and must not cost the card it sits in. Each shelf is
 * read on its own so one missing table does not empty the others. (It also
 * deliberately does not go through `getSessionStarters`, which seeds the
 * starter rows on first read — opening the dashboard must not write.)
 *
 * Only names and tags are read: no previews are signed and no notes loaded.
 */
const KINDS_FOR_STARTER: Record<StarterCategory, SessionKind[]> = {
  "music-production": ["create"],
  "sound-design": ["sound_design"],
  performance: ["perform"],
  content: [],
};

const KINDS_FOR_TEMPLATE: Partial<Record<TemplateCategory, SessionKind[]>> = {
  "sound-design": ["sound_design"],
  arrangement: ["arrangement"],
  mixing: ["mixing"],
  mastering: ["completion"],
  workflow: ["create"],
  performance: ["perform"],
  rehearsal: ["perform"],
};

async function shelf<T>(name: string, read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read();
  } catch (error) {
    logSupabaseError(`studio-assets:${name}`, error);
    return [];
  }
}

async function presets(): Promise<StudioAsset[]> {
  const { data, error } = await getServerSupabase()
    .from("library_presets")
    .select("id, name, plugin, category, favorite, core")
    .eq("owner_id", OWNER_ID)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    type: "preset" as const,
    id: row.id,
    name: row.name,
    detail: [row.plugin?.trim(), row.category].filter(Boolean).join(" · "),
    href: `/library?q=${encodeURIComponent(row.name)}`,
    keywords: [row.category, row.plugin ?? ""].filter(Boolean),
    kinds: [],
    starred: row.favorite || row.core,
  }));
}

async function loopStacks(): Promise<StudioAsset[]> {
  const { data, error } = await getServerSupabase()
    .from("library_loop_stacks")
    .select("id, name, music_key, bpm, components, favorite")
    .eq("owner_id", OWNER_ID)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const parts = Array.isArray(row.components)
      ? row.components.flatMap((c) =>
          c && typeof c === "object" && "name" in c && typeof c.name === "string" ? [c.name] : [],
        )
      : [];
    return {
      type: "loopStack" as const,
      id: row.id,
      name: row.name,
      detail: [row.music_key?.trim(), row.bpm ? `${row.bpm} BPM` : null].filter(Boolean).join(" · "),
      href: `/library?q=${encodeURIComponent(row.name)}`,
      keywords: parts,
      kinds: [],
      starred: row.favorite,
    };
  });
}

async function starters(): Promise<StudioAsset[]> {
  const { data, error } = await getServerSupabase()
    .from("session_templates")
    .select("id, name, starter_data, default_duration_minutes, is_favorite, archived_at")
    .eq("owner_id", OWNER_ID)
    .not("starter_data", "is", null)
    .is("archived_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const raw =
      row.starter_data && typeof row.starter_data === "object" && !Array.isArray(row.starter_data)
        ? row.starter_data.category
        : null;
    const category = typeof raw === "string" && raw in STARTER_CATEGORY_LABELS ? (raw as StarterCategory) : null;
    return {
      type: "starter" as const,
      id: row.id,
      name: row.name,
      detail: [category ? STARTER_CATEGORY_LABELS[category] : null, `${row.default_duration_minutes} min`]
        .filter(Boolean)
        .join(" · "),
      href: `/session-starters/${row.id}`,
      keywords: category ? [STARTER_CATEGORY_LABELS[category]] : [],
      kinds: category ? KINDS_FOR_STARTER[category] : [],
      starred: row.is_favorite,
    };
  });
}

async function padLayouts(): Promise<StudioAsset[]> {
  const { data, error } = await getServerSupabase()
    .from("pad_layouts")
    .select("id, name, layout")
    .eq("owner_id", OWNER_ID)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const pads = Object.values(readPadLayout(row.layout).layout.pads);
    const categories = PAD_CATEGORIES.filter((c) => pads.some((p) => p.category === c.key));
    const names = pads.map((p) => p.name).filter(Boolean);
    return {
      type: "padLayout" as const,
      id: row.id,
      name: row.name,
      detail:
        categories.length > 0
          ? categories
              .slice(0, 3)
              .map((c) => c.label)
              .join(", ")
          : "No pads assigned",
      href: `/pad-layouts?layout=${row.id}`,
      keywords: [...categories.map((c) => c.key), ...names],
      kinds: ["perform" as const],
      starred: false,
    };
  });
}

function templates(): StudioAsset[] {
  return TEMPLATES.map((t) => ({
    type: "template" as const,
    id: t.id,
    name: t.name,
    detail: TEMPLATE_CATEGORY_LABELS[t.category],
    href: `/templates/${t.id}`,
    keywords: t.tags,
    kinds: KINDS_FOR_TEMPLATE[t.category] ?? [],
    starred: false,
  }));
}

export const getStudioAssetsCached = cache(async (): Promise<StudioAsset[]> => {
  const [p, l, s, pl] = await Promise.all([
    shelf("presets", presets),
    shelf("loop-stacks", loopStacks),
    shelf("starters", starters),
    shelf("pad-layouts", padLayouts),
  ]);
  return [...p, ...l, ...s, ...pl, ...templates()];
});
