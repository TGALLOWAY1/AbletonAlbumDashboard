import {
  zip,
  Unzip,
  UnzipInflate,
  strToU8,
  strFromU8,
  type Zippable,
} from "fflate";
import { z } from "zod";
import {
  type Rack,
  type Asset,
  type Library,
  emptyLibrary,
  validateLibrary,
  uid,
} from "./model";
import { duplicateRack } from "./commands";
import { buildSteps } from "./build-domain";
import { inspectImage, IMAGE_LIMIT } from "./images";
export const BACKUP_LIMIT = 100 * 1024 * 1024,
  ENTRY_LIMIT = 250;
const manifestSchema = z.object({
  format: z.literal("macromap"),
  version: z.literal(1),
  assets: z
    .array(
      z.object({
        id: z.uuid(),
        file: z.string(),
        thumbnail: z.string(),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        thumbnailSha256: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .max(200),
});
export type StagedImport = {
  library: Library;
  assets: Asset[];
  warnings: string[];
};
function pruned(racks: Rack[]) {
  return racks.map((source) => {
    const r = structuredClone(source);
    const used = new Set(r.devices.map((d) => d.imageId).filter(Boolean));
    r.assets = r.assets.filter((a) => used.has(a.id));
    return r;
  });
}
export function designJSON(racks: Rack[]) {
  const library = { ...emptyLibrary(), racks: pruned(racks) };
  for (const r of library.racks) for (const a of r.assets) a.missing = true;
  return JSON.stringify(library, null, 2);
}
async function sha(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new Uint8Array(bytes).buffer,
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function backupZIP(
  racks: Rack[],
  load: (id: string) => Promise<Asset | undefined>,
): Promise<Blob> {
  const library = { ...emptyLibrary(), racks: pruned(racks) };
  validateLibrary(library);
  const entries: Zippable = {};
  const manifest: z.infer<typeof manifestSchema> = {
    format: "macromap",
    version: 1,
    assets: [],
  };
  let total = 0;
  const ids = [
    ...new Set(library.racks.flatMap((r) => r.assets.map((a) => a.id))),
  ];
  for (const id of ids) {
    const a = await load(id);
    if (!a) {
      for (const r of library.racks)
        for (const m of r.assets) if (m.id === id) m.missing = true;
      continue;
    }
    const bytes = new Uint8Array(await a.blob.arrayBuffer()),
      thumb = new Uint8Array(await a.thumbnail.arrayBuffer());
    total += bytes.length + thumb.length;
    if (total > BACKUP_LIMIT || Object.keys(entries).length + 4 > ENTRY_LIMIT)
      throw new Error(
        "Backup exceeds 100 MB or 250 entries. Export fewer racks at once.",
      );
    const file = `assets/${id}.image`,
      thumbnail = `assets/${id}.thumb`;
    entries[file] = [bytes, { level: 0 }];
    entries[thumbnail] = [thumb, { level: 0 }];
    manifest.assets.push({
      id,
      file,
      thumbnail,
      sha256: await sha(bytes),
      thumbnailSha256: await sha(thumb),
    });
  }
  entries["manifest.json"] = strToU8(JSON.stringify(manifest));
  entries["projects.json"] = strToU8(JSON.stringify(library));
  total +=
    JSON.stringify(library).length * 3 + JSON.stringify(manifest).length * 3;
  if (total > BACKUP_LIMIT) throw new Error("Backup exceeds 100 MB");
  const bytes = await new Promise<Uint8Array>((resolve, reject) =>
    zip(entries, { level: 6 }, (e, data) => (e ? reject(e) : resolve(data))),
  );
  return new Blob([new Uint8Array(bytes)], { type: "application/zip" });
}
export function safePath(path: string) {
  return (
    !!path &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !path.includes(":") &&
    !path.includes("\0") &&
    !path.split("/").some((p) => p === ".." || p === "." || !p)
  );
}
// Validate central AND local directory paths before decompression. ZIP64 and encryption are intentionally unsupported.
export function inspectZIP(bytes: Uint8Array) {
  if (bytes.length > BACKUP_LIMIT)
    throw new Error("Backup file exceeds 100 MB");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error("Invalid ZIP directory");
  const count = view.getUint16(end + 10, true),
    directorySize = view.getUint32(end + 12, true),
    offset = view.getUint32(end + 16, true);
  if (
    view.getUint16(end + 4, true) ||
    view.getUint16(end + 6, true) ||
    view.getUint16(end + 8, true) !== count ||
    count === 65535 ||
    count > ENTRY_LIMIT ||
    offset + directorySize !== end
  )
    throw new Error("Unsupported or oversized ZIP directory");
  const paths = new Map<string, number>();
  let cursor = offset,
    total = 0;
  const ranges: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50)
      throw new Error("Invalid ZIP entry");
    const flags = view.getUint16(cursor + 8, true),
      method = view.getUint16(cursor + 10, true),
      compressed = view.getUint32(cursor + 20, true),
      size = view.getUint32(cursor + 24, true),
      length = view.getUint16(cursor + 28, true),
      extra = view.getUint16(cursor + 30, true),
      comment = view.getUint16(cursor + 32, true),
      local = view.getUint32(cursor + 42, true);
    if (
      cursor + 46 + length + extra + comment > end ||
      flags & 1 ||
      ![0, 8].includes(method) ||
      size === 0xffffffff ||
      local + 30 > offset
    )
      throw new Error("Unsupported ZIP entry");
    const path = strFromU8(bytes.subarray(cursor + 46, cursor + 46 + length));
    if (!safePath(path) || paths.has(path))
      throw new Error("Unsafe or duplicate ZIP path");
    if (view.getUint32(local, true) !== 0x04034b50)
      throw new Error("Invalid local ZIP header");
    const localLength = view.getUint16(local + 26, true),
      localExtra = view.getUint16(local + 28, true),
      start = local + 30 + localLength + localExtra;
    if (
      start + compressed > offset ||
      view.getUint16(local + 8, true) !== method ||
      view.getUint16(local + 6, true) !== flags ||
      strFromU8(bytes.subarray(local + 30, local + 30 + localLength)) !== path
    )
      throw new Error("ZIP headers disagree");
    if (
      !(flags & 8) &&
      (view.getUint32(local + 18, true) !== compressed ||
        view.getUint32(local + 22, true) !== size)
    )
      throw new Error("ZIP size mismatch");
    ranges.push([local, start + compressed]);
    paths.set(path, size);
    total += size;
    if (total > BACKUP_LIMIT) throw new Error("ZIP expansion exceeds 100 MB");
    cursor += 46 + length + extra + comment;
  }
  if (cursor !== end) throw new Error("Invalid ZIP directory length");
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++)
    if (ranges[i][0] < ranges[i - 1][1])
      throw new Error("Overlapping ZIP entries");
  return paths;
}
export function unzipSafe(bytes: Uint8Array) {
  const expected = inspectZIP(bytes),
    result: Record<string, Uint8Array> = {},
    seen = new Set<string>();
  let total = 0;
  const unzip = new Unzip((file) => {
    if (!expected.has(file.name) || seen.has(file.name))
      throw new Error("Unexpected ZIP entry");
    seen.add(file.name);
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, data, final) => {
      if (error) throw error;
      size += data.length;
      total += data.length;
      if (size > expected.get(file.name)! || total > BACKUP_LIMIT) {
        file.terminate();
        throw new Error("ZIP expansion limit exceeded");
      }
      chunks.push(data);
      if (final) {
        if (size !== expected.get(file.name))
          throw new Error("ZIP expanded size mismatch");
        const output = new Uint8Array(size);
        let pos = 0;
        for (const chunk of chunks) {
          output.set(chunk, pos);
          pos += chunk.length;
        }
        result[file.name] = output;
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // Bound each input push so a deceptive declared size cannot allocate an entire bomb at once.
  for (let offset = 0; offset < bytes.length; offset += 1024)
    unzip.push(
      bytes.subarray(offset, offset + 1024),
      offset + 1024 >= bytes.length,
    );
  if (Object.keys(result).length !== expected.size)
    throw new Error("Incomplete ZIP");
  return result;
}
export function parseDesignJSON(text: string): Library {
  if (text.length > BACKUP_LIMIT) throw new Error("Design exceeds 100 MB");
  const raw = JSON.parse(text);
  function rejectPrototypeKeys(value: unknown) {
    if (value && typeof value === "object")
      for (const [key, child] of Object.entries(value)) {
        if (["__proto__", "constructor", "prototype"].includes(key))
          throw new Error("Unsafe object key");
        rejectPrototypeKeys(child);
      }
  }
  rejectPrototypeKeys(raw);
  return validateLibrary(raw);
}
export function remapImport(library: Library, assets: Asset[]): StagedImport {
  const assetMap = new Map<string, string>();
  for (const r of library.racks)
    for (const a of r.assets)
      if (!assetMap.has(a.id)) assetMap.set(a.id, uid());
  const warnings: string[] = [];
  const racks = library.racks.map((source) => {
    const r = duplicateRack(source);
    r.name = `${source.name.slice(0, 147)} imported`;
    for (const a of r.assets) {
      const original = a.id;
      a.id = assetMap.get(original)!;
      a.missing = !assets.some((asset) => asset.id === original);
      if (a.missing)
        warnings.push(`${source.name}: missing screenshot ${original}`);
    }
    for (const d of r.devices)
      if (d.imageId) d.imageId = assetMap.get(d.imageId)!;
    for (const p of r.pins) p.imageId = assetMap.get(p.imageId)!;
    const oldSteps = buildSteps(source),
      newSteps = buildSteps(r);
    for (let i = 0; i < oldSteps.length; i++) {
      const checkpoint = source.checkpoints[oldSteps[i].key];
      if (checkpoint)
        r.checkpoints[newSteps[i].key] = {
          ...checkpoint,
          fingerprint:
            checkpoint.fingerprint === oldSteps[i].fingerprint
              ? newSteps[i].fingerprint
              : checkpoint.fingerprint,
        };
    }
    return r;
  });
  const remapped = { ...emptyLibrary(), racks };
  validateLibrary(remapped);
  return {
    library: remapped,
    assets: assets.map((a) => ({ ...a, id: assetMap.get(a.id)! })),
    warnings,
  };
}
export async function stageImport(file: File): Promise<StagedImport> {
  if (file.size > BACKUP_LIMIT) throw new Error("Import exceeds 100 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    return remapImport(parseDesignJSON(strFromU8(bytes)), []);
  const entries = unzipSafe(bytes);
  if (!entries["manifest.json"] || !entries["projects.json"])
    throw new Error("Missing MacroMap manifest or projects");
  const manifest = manifestSchema.parse(
      JSON.parse(strFromU8(entries["manifest.json"])),
    ),
    lib = parseDesignJSON(strFromU8(entries["projects.json"]));
  const paths = new Set(["manifest.json", "projects.json"]),
    ids = new Set<string>(),
    assets: Asset[] = [];
  for (const entry of manifest.assets) {
    if (
      ids.has(entry.id) ||
      !safePath(entry.file) ||
      !safePath(entry.thumbnail) ||
      paths.has(entry.file) ||
      paths.has(entry.thumbnail) ||
      entry.file === entry.thumbnail
    )
      throw new Error("Duplicate or unsafe manifest path");
    ids.add(entry.id);
    paths.add(entry.file);
    paths.add(entry.thumbnail);
    const meta = lib.racks
      .flatMap((r) => r.assets)
      .find((a) => a.id === entry.id);
    if (!meta) throw new Error("Unreferenced manifest asset");
    const data = entries[entry.file],
      thumbnail = entries[entry.thumbnail];
    if (!data || !thumbnail) continue;
    if (
      data.length > IMAGE_LIMIT ||
      thumbnail.length > IMAGE_LIMIT ||
      (await sha(data)) !== entry.sha256 ||
      (await sha(thumbnail)) !== entry.thumbnailSha256
    )
      throw new Error("Screenshot integrity check failed");
    const header = inspectImage(data),
      thumbHeader = inspectImage(thumbnail);
    if (
      header.mime !== meta.mime ||
      header.width !== meta.width ||
      header.height !== meta.height ||
      data.length !== meta.bytes ||
      thumbHeader.width > 320 ||
      thumbHeader.height > 320
    )
      throw new Error("Screenshot metadata does not match its bytes");
    const blob = new Blob([new Uint8Array(data)], { type: meta.mime }),
      thumb = new Blob([new Uint8Array(thumbnail)], { type: thumbHeader.mime });
    const decoded = await createImageBitmap(blob),
      decodedThumb = await createImageBitmap(thumb);
    try {
      if (decoded.width !== meta.width || decoded.height !== meta.height)
        throw new Error("Decoded image dimensions disagree");
    } finally {
      decoded.close();
      decodedThumb.close();
    }
    assets.push({ ...meta, missing: false, blob, thumbnail: thumb });
  }
  if (Object.keys(entries).some((path) => !paths.has(path)))
    throw new Error("Unexpected backup file");
  return remapImport(lib, assets);
}
