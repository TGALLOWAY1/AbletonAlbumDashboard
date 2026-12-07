import type { PaletteItem } from "@/lib/palette";
import type { SessionKind } from "@/lib/session-kinds";

/**
 * Matching what a song needs to what the studio already has.
 *
 * The Library, Session Starters, Pad Layouts and Templates each live on
 * their own page and stay there. This file is only the lookup that lets a
 * need on a track — "Sub (Bass) is missing" — point at the preset, starter,
 * layout or template that answers it, so nobody has to go searching for
 * something they already made. Pure: assets come in as a flat list of
 * `StudioAsset` summaries, matches come out with the reason attached.
 *
 * Matching is by words, deliberately. The palette's categories are the
 * user's own free text, so there is no id to join on; what there is, is that
 * a missing "Reese bass" and a preset filed under Bass share a word. A match
 * is offered as "from your studio", never as "the answer".
 */
export const STUDIO_ASSET_TYPES = ["preset", "loopStack", "starter", "padLayout", "template"] as const;
export type StudioAssetType = (typeof STUDIO_ASSET_TYPES)[number];

export const STUDIO_ASSET_LABELS: Record<StudioAssetType, string> = {
  preset: "Preset",
  loopStack: "Loop stack",
  starter: "Session starter",
  padLayout: "Push layout",
  template: "Template",
};

export type StudioAsset = {
  type: StudioAssetType;
  id: string;
  name: string;
  /** A few words under the name: "Serum · Bass", "Sound Design · 40 min". */
  detail: string;
  href: string;
  /**
   * The words it answers to, lower-case: its category, tags, plugin, the
   * names on a pad layout's pads. The name's own words are added on match.
   */
  keywords: string[];
  /** Which kinds of session it is for, when the asset itself says. */
  kinds: SessionKind[];
  /** A favourite or "core" asset — the user's own mark that it is good. */
  starred: boolean;
};

/**
 * Words that mean the same shelf. One direction only: a need for "bass"
 * also searches "sub"; nothing here invents a need.
 */
const RELATED: Record<string, string[]> = {
  drums: ["drum", "kick", "snare", "hat", "hats", "clap", "perc", "percussion", "cymbals", "tom", "rack"],
  bass: ["sub", "reese", "808", "low"],
  melodic: ["lead", "keys", "chords", "chord", "pad", "pads", "pluck", "arp", "melody", "synth"],
  fx: ["riser", "risers", "impact", "sweep", "texture", "transition", "transitions", "noise", "atmosphere"],
  lead: ["melodic", "melody"],
  pad: ["pads", "atmosphere", "melodic", "chords"],
  chords: ["chord", "keys", "melodic"],
  keys: ["chords", "melodic", "piano"],
  vocal: ["vocals", "vox", "chops"],
};

const STOP_WORDS = new Set(["the", "a", "an", "and", "for", "of", "to", "in", "new", "main", "missing"]);

/** Lower-case words of at least two letters, singular and plural folded. */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function fold(word: string): string {
  return word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
}

/** The words a need searches by, strongest first: its name, then its shelf. */
export function needTerms(need: { name: string; category: string }): {
  name: Set<string>;
  shelf: Set<string>;
} {
  const name = new Set(wordsOf(need.name).map(fold));
  const shelf = new Set<string>();
  for (const word of [...wordsOf(need.category), ...name]) {
    shelf.add(fold(word));
    for (const related of RELATED[word] ?? RELATED[fold(word)] ?? []) shelf.add(fold(related));
  }
  return { name, shelf };
}

/**
 * How well an asset answers a need. Zero means "do not offer it". A word of
 * the need's own name counts for most; the shelf (category and its related
 * words) is the fallback that still finds a Bass preset for a missing "Sub".
 */
export function matchScore(need: { name: string; category: string }, asset: StudioAsset): number {
  const terms = needTerms(need);
  const nameWords = new Set(wordsOf(asset.name).map(fold));
  const keywords = new Set(asset.keywords.flatMap((k) => wordsOf(k)).map(fold));
  let score = 0;
  for (const word of terms.name) {
    if (nameWords.has(word)) score += 4;
    else if (keywords.has(word)) score += 3;
  }
  for (const word of terms.shelf) {
    if (terms.name.has(word)) continue;
    if (keywords.has(word)) score += 2;
    else if (nameWords.has(word)) score += 1;
  }
  if (score > 0 && asset.starred) score += 1;
  return score;
}

export type AssetSuggestion = {
  asset: StudioAsset;
  /** Why it is here, in the track's terms: "For the missing Sub". */
  reason: string;
};

/** Best matches for one need, at most one per asset type unless asked. */
export function assetsForNeed(
  need: { name: string; category: string },
  assets: readonly StudioAsset[],
  options: { limit?: number; perType?: number } = {},
): StudioAsset[] {
  const { limit = 3, perType = 1 } = options;
  const ranked = assets
    .map((asset, index) => ({ asset, index, score: matchScore(need, asset) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const taken = new Map<StudioAssetType, number>();
  const out: StudioAsset[] = [];
  for (const { asset } of ranked) {
    const used = taken.get(asset.type) ?? 0;
    if (used >= perType) continue;
    taken.set(asset.type, used + 1);
    out.push(asset);
    if (out.length >= limit) break;
  }
  return out;
}

/** The kinds of asset worth offering for a kind of session, in order. */
const TYPES_FOR_KIND: Partial<Record<SessionKind, StudioAssetType[]>> = {
  sound_design: ["preset", "loopStack", "starter", "template", "padLayout"],
  arrangement: ["template", "loopStack"],
  mixing: ["template"],
  completion: ["template"],
  create: ["starter", "template", "padLayout"],
  build: ["template", "padLayout"],
  perform: ["padLayout", "starter"],
};

/**
 * What to put beside a session plan: for a sound-design session, the assets
 * that answer the gaps it is about to work on; for the others, the starters
 * and templates made for that kind of session. Capped — a recommendation is
 * a short list, and the full shelves are one link away.
 */
export function assetsForSession(input: {
  kind: SessionKind;
  /** The sounds this session is about (required gaps, in palette order). */
  gaps: readonly Pick<PaletteItem, "name" | "category">[];
  assets: readonly StudioAsset[];
  limit?: number;
}): AssetSuggestion[] {
  const { kind, gaps, assets, limit = 4 } = input;
  const types = TYPES_FOR_KIND[kind];
  if (!types) return [];
  const pool = assets.filter((a) => types.includes(a.type));
  const out: AssetSuggestion[] = [];
  const seen = new Set<string>();
  const push = (asset: StudioAsset, reason: string) => {
    const key = `${asset.type}:${asset.id}`;
    if (seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push({ asset, reason });
  };

  if (kind === "sound_design") {
    // Two passes, so the first gap does not take every slot.
    const perGap = gaps.slice(0, 3).map((gap) => ({
      gap,
      matches: assetsForNeed(gap, pool, { limit: 3 }),
    }));
    for (let round = 0; round < 3; round += 1) {
      for (const { gap, matches } of perGap) {
        const asset = matches[round];
        if (asset) push(asset, `For the missing ${gap.name}`);
      }
    }
  }

  // Then what is made for this kind of session, the user's starred first.
  const forKind = pool
    .filter((a) => a.kinds.includes(kind))
    .sort((a, b) => Number(b.starred) - Number(a.starred) || types.indexOf(a.type) - types.indexOf(b.type));
  for (const asset of forKind) {
    push(asset, `Made for ${KIND_PHRASE[kind] ?? "this kind of session"}`);
  }
  return out;
}

const KIND_PHRASE: Partial<Record<SessionKind, string>> = {
  sound_design: "sound design",
  arrangement: "arranging",
  mixing: "mixing",
  completion: "finishing",
  create: "starting something new",
  build: "building assets",
  perform: "performing",
};
