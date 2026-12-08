import { z } from "zod";
import { MAX_SECTION_BARS, MAX_SECTION_NAME_LENGTH, MAX_SECTIONS } from "@/lib/arrangement";

/**
 * Reading the arrangement locators out of an Ableton Live set, so a song's
 * sections do not have to be typed in twice.
 *
 * A `.als` file is gzipped XML. Locators — the named markers along the top
 * of Live's Arrangement View — are stored as
 *
 *     <Locator Id="3"><Time Value="64" /><Name Value="Drop A" /> … </Locator>
 *
 * with `Time` in beats from the start of the song. That is all this reads.
 * The file is opened **in the browser** (`readAlsFile`, below): it is never
 * uploaded, and nothing else in the set — clips, devices, samples — is
 * looked at. A web page cannot watch the studio's disk, so the user picks
 * the file; that one pick replaces typing every section name and bar count.
 *
 * What it can and cannot know, said plainly wherever it is shown:
 *
 *   - A locator says where a section **starts**. A section's length is the
 *     distance to the next locator, so the *last* section has no length —
 *     nothing in the locators says where the song ends, and it is left blank
 *     rather than guessed.
 *   - Bars assume four beats to the bar. A set in another time signature
 *     would need its bar counts corrected by hand.
 *   - A set with no locators gives nothing, and the page says so.
 */
export type AlsLocator = { name: string; beats: number };

export type AlsRead = {
  locators: AlsLocator[];
  /** The set's tempo, when the file states one. Shown, never written. */
  tempo: number | null;
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
};

export function decodeXml(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

const LOCATOR = /<Locator\b[^>]*>([\s\S]*?)<\/Locator>/g;
const TIME = /<Time\s+Value="(-?[\d.]+)"/;
const NAME = /<Name\s+Value="([^"]*)"/;
const TEMPO = /<Tempo>\s*(?:<LomId[^>]*\/>\s*)?<Manual\s+Value="([\d.]+)"/;

/** Every complete `<Locator>` element in a piece of Live-set XML. */
export function scanLocators(xml: string): AlsLocator[] {
  const found: AlsLocator[] = [];
  for (const match of xml.matchAll(LOCATOR)) {
    const time = TIME.exec(match[1]);
    if (!time) continue;
    const beats = Number(time[1]);
    if (!Number.isFinite(beats) || beats < 0) continue;
    const name = NAME.exec(match[1]);
    found.push({ name: decodeXml(name?.[1] ?? "").trim(), beats });
  }
  return found;
}

export function scanTempo(xml: string): number | null {
  const match = TEMPO.exec(xml);
  if (!match) return null;
  const tempo = Number(match[1]);
  return Number.isFinite(tempo) && tempo >= 20 && tempo <= 999 ? Math.round(tempo * 100) / 100 : null;
}

/**
 * Scans a Live set a chunk at a time. A set can decompress to hundreds of
 * megabytes, nearly all of it clips and devices, so the text is never held
 * whole: after each chunk the complete locators are taken out and only the
 * tail that could still be the start of one is kept.
 */
export function createLocatorScanner() {
  let buffer = "";
  const locators: AlsLocator[] = [];
  let tempo: number | null = null;

  return {
    push(chunk: string) {
      buffer += chunk;
      if (tempo == null) tempo = scanTempo(buffer);
      locators.push(...scanLocators(buffer));
      // Keep from the last unclosed `<Locator`, or just enough of the tail
      // for a tag split across two chunks.
      const lastOpen = buffer.lastIndexOf("<Locator");
      const lastClose = buffer.lastIndexOf("</Locator>");
      const afterClose = lastClose < 0 ? 0 : lastClose + "</Locator>".length;
      const keepFrom = lastOpen > lastClose ? lastOpen : Math.max(afterClose, buffer.length - 256);
      buffer = buffer.slice(Math.max(0, keepFrom));
    },
    result(): AlsRead {
      return { locators, tempo };
    },
  };
}

/**
 * Open a `.als` file the user picked and read its locators. Browser only:
 * it uses `DecompressionStream`, and the bytes never leave the page.
 *
 * Throws an `Error` whose message is written for the person — the caller
 * toasts it.
 */
export async function readAlsFile(file: Blob): Promise<AlsRead> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot open Ableton project files. Try a current Chrome, Edge, Firefox or Safari.");
  }
  const scanner = createLocatorScanner();
  try {
    const reader = file
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
      .pipeThrough(new TextDecoderStream())
      .getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) scanner.push(value);
    }
  } catch {
    throw new Error("That file could not be read as an Ableton Live set (.als).");
  }
  return scanner.result();
}

// ------------------------------------------------------- into sections ----

export type ImportedSection = { name: string; bars: number | null };

/**
 * Locators as sections, in song order. A locator with no name is called
 * "Section N" by its position; two locators on the same beat are one.
 */
export function locatorsToSections(
  locators: readonly AlsLocator[],
  beatsPerBar = 4,
): ImportedSection[] {
  const ordered = [...locators].sort((a, b) => a.beats - b.beats);
  const unique = ordered.filter((l, i) => i === 0 || l.beats !== ordered[i - 1].beats);
  return unique.slice(0, MAX_SECTIONS).map((locator, index) => {
    const next = unique[index + 1];
    const bars = next ? Math.round((next.beats - locator.beats) / beatsPerBar) : null;
    return {
      name: (locator.name || `Section ${index + 1}`).slice(0, MAX_SECTION_NAME_LENGTH),
      bars: bars != null && bars >= 1 && bars <= MAX_SECTION_BARS ? bars : null,
    };
  });
}

function key(name: string): string {
  return name.trim().toLowerCase();
}

export type ImportSlot =
  | { kind: "existing"; id: string; name: string; bars: number | null; fillBars: number | null }
  | { kind: "new"; name: string; bars: number | null };

export type ImportPlan = {
  /** The song's running order after the import. */
  order: ImportSlot[];
  added: number;
  /** Existing sections that gain a bar count they did not have. */
  filled: number;
  /** Imported sections the song already has, left as they are. */
  matched: number;
};

/**
 * How an import lands on a song that may already have sections.
 *
 * Nothing is ever replaced or removed. A section the song already has (same
 * name, the n-th "Drop" matching the n-th "Drop") is kept exactly as it is —
 * status, notes and tasks included — and only gains a bar count if it had
 * none. A section the song lacks is added, not arranged, right after the
 * nearest earlier section that matched, so the import keeps the project's
 * order without disturbing the user's.
 */
export function planSectionImport(
  existing: readonly { id: string; name: string; bars: number | null }[],
  incoming: readonly ImportedSection[],
): ImportPlan {
  const order: ImportSlot[] = existing.map((s) => ({
    kind: "existing",
    id: s.id,
    name: s.name,
    bars: s.bars,
    fillBars: null,
  }));
  const taken = new Set<number>();
  let added = 0;
  let filled = 0;
  let matched = 0;
  // Where the previous imported section sits now; new ones go just after it.
  let cursor = -1;

  for (const section of incoming) {
    const at = order.findIndex(
      (slot, index) => slot.kind === "existing" && !taken.has(index) && key(slot.name) === key(section.name),
    );
    if (at >= 0) {
      const slot = order[at];
      if (slot.kind === "existing" && slot.bars == null && section.bars != null) {
        slot.fillBars = section.bars;
        filled += 1;
      }
      taken.add(at);
      matched += 1;
      cursor = at;
      continue;
    }
    if (order.length >= MAX_SECTIONS) continue;
    const insertAt = cursor + 1;
    order.splice(insertAt, 0, { kind: "new", name: section.name, bars: section.bars });
    // Every index at or after the insertion moved down by one.
    const shifted = new Set<number>();
    for (const index of taken) shifted.add(index >= insertAt ? index + 1 : index);
    taken.clear();
    for (const index of shifted) taken.add(index);
    taken.add(insertAt);
    cursor = insertAt;
    added += 1;
  }

  return { order, added, filled, matched };
}

export const importSectionsSchema = z.object({
  trackId: z.string().uuid("That track could not be found."),
  sections: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(MAX_SECTION_NAME_LENGTH),
        bars: z.number().int().min(1).max(MAX_SECTION_BARS).nullable(),
      }),
    )
    .min(1, "That file has no locators to import.")
    .max(MAX_SECTIONS, `A song can have up to ${MAX_SECTIONS} sections.`),
});
