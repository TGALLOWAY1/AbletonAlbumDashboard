import { describe, it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { CATALOG } from "../catalog";
import { createRack, createMacro } from "../commands";
import { addDevice, createMapping } from "../mapping-domain";
import { type Asset, emptyLibrary, uid, validateLibrary } from "../model";
import { attachImage, placePin } from "../images";
import {
  backupZIP,
  unzipSafe,
  parseDesignJSON,
  remapImport,
  designJSON,
  inspectZIP,
} from "../transfers";
import { buildSteps, macroLayoutSVG } from "../build-domain";
function richFixture() {
  const r = createRack("A <script>alert(1)</script>"),
    m = createMacro(r, 2, "Growl"),
    d = addDevice(r, CATALOG[0], "Utility");
  const map = createMapping(r, m.id, {
    deviceId: d.id,
    moduleInstancePath: [],
    parameterId: "gain",
  });
  const a: Asset = {
    id: uid(),
    mime: "image/png",
    width: 100,
    height: 50,
    bytes: 4,
    revision: 1,
    missing: false,
    blob: new Blob(["data"]),
    thumbnail: new Blob(["tiny"]),
  };
  attachImage(r, d.id, a);
  placePin(r, map.target, 0.2, 0.3);
  r.variations.push({ id: uid(), name: "Drop", values: { [m.id]: 0.713 } });
  return { r, m, d, map, a };
}
describe("backup restoration and hostile imports", () => {
  it("fully remaps dependent records and pins with no source mutation", () => {
    const { r, m, d, map, a } = richFixture(),
      source = JSON.stringify(r);
    const staged = remapImport({ ...emptyLibrary(), racks: [r] }, [a]);
    const copy = staged.library.racks[0];
    expect(copy.id).not.toBe(r.id);
    expect(copy.macros[0].id).not.toBe(m.id);
    expect(copy.devices[0].id).not.toBe(d.id);
    expect(copy.mappings[0].id).not.toBe(map.id);
    expect(copy.mappings[0].macroId).toBe(copy.macros[0].id);
    expect(copy.pins[0].target).toEqual(copy.mappings[0].target);
    expect(copy.pins[0].imageId).toBe(staged.assets[0].id);
    expect(copy.variations[0].values[copy.macros[0].id]).toBe(0.713);
    expect(copy.devices[0].definition).toEqual(d.definition);
    expect(JSON.stringify(r)).toBe(source);
    validateLibrary({ ...emptyLibrary(), racks: [r, copy] });
  });
  it("backs up blobs, snapshots, and typed special values", async () => {
    const { r, a } = richFixture();
    const bytes = new Uint8Array(
      await (await backupZIP([r], async () => a)).arrayBuffer(),
    );
    const entries = unzipSafe(bytes);
    expect(Object.keys(entries)).toHaveLength(4);
    const lib = parseDesignJSON(
      new TextDecoder().decode(entries["projects.json"]),
    );
    expect(lib.racks[0].devices[0].definition.parameters[0].minimum).toEqual({
      kind: "special",
      token: "negative-infinity",
    });
    expect(new TextDecoder().decode(entries[`assets/${a.id}.image`])).toBe(
      "data",
    );
  });
  it("JSON-only imports preserve explicit missing asset warnings", () => {
    const { r } = richFixture();
    const staged = remapImport(parseDesignJSON(designJSON([r])), []);
    expect(staged.warnings).toHaveLength(1);
    expect(staged.library.racks[0].assets[0].missing).toBe(true);
    expect(staged.library.racks[0].pins).toHaveLength(1);
  });
  it("rejects future schemas, dangling targets, invalid normalized values and unsafe keys", () => {
    const { r } = richFixture();
    expect(() =>
      parseDesignJSON(JSON.stringify({ ...emptyLibrary(), schemaVersion: 99 })),
    ).toThrow();
    r.macros[0].value = 2;
    expect(() =>
      parseDesignJSON(JSON.stringify({ ...emptyLibrary(), racks: [r] })),
    ).toThrow();
    expect(() => parseDesignJSON('{"__proto__":{}}')).toThrow(
      "Unsafe object key",
    );
  });
  it("rejects traversal, duplicated directory paths, excessive entries and expansion metadata", () => {
    expect(() => unzipSafe(zipSync({ "../evil": strToU8("x") }))).toThrow(
      "Unsafe",
    );
    const entries = Object.fromEntries(
      Array.from({ length: 251 }, (_, i) => [String(i), strToU8("a")]),
    );
    expect(() => inspectZIP(zipSync(entries))).toThrow();
    const zip = zipSync({ a: strToU8("a"), b: strToU8("b") }, { level: 0 });
    const view = new DataView(zip.buffer);
    for (let i = 0; i < zip.length - 46; i++)
      if (view.getUint32(i, true) === 0x02014b50)
        view.setUint32(i + 24, 101 * 1024 * 1024, true);
    expect(() => inspectZIP(zip)).toThrow();
  });
  it("marks only changed build instructions stale and escapes exported SVG", () => {
    const { r, map } = richFixture();
    const before = buildSteps(r);
    map.maximum = { kind: "explicit", value: { kind: "number", value: 20 } };
    const after = buildSteps(r);
    expect(after[0].fingerprint).toBe(before[0].fingerprint);
    expect(after[1].fingerprint).not.toBe(before[1].fingerprint);
    const svg = macroLayoutSVG(r);
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg.match(/<title>Slot/g)).toHaveLength(16);
  });
});
it("restores matching build checkpoints after ID remapping and retains stale status", () => {
  const { r, a } = richFixture();
  const steps = buildSteps(r);
  for (const s of steps)
    r.checkpoints[s.key] = {
      fingerprint: s.fingerprint,
      checkedAt: "2026-09-12",
    };
  const copy = remapImport({ ...emptyLibrary(), racks: [r] }, [a]).library
    .racks[0];
  for (const step of buildSteps(copy))
    expect(copy.checkpoints[step.key]?.fingerprint).toBe(step.fingerprint);
  r.mappings[0].notes = "Changed since checking";
  const stale = remapImport({ ...emptyLibrary(), racks: [r] }, [a]).library
    .racks[0];
  expect(stale.checkpoints[buildSteps(stale)[1].key]?.fingerprint).not.toBe(
    buildSteps(stale)[1].fingerprint,
  );
});
it("rejects shared asset IDs with conflicting immutable metadata", () => {
  const { r } = richFixture();
  const other = structuredClone(r);
  other.id = uid();
  other.macros = [];
  other.slots = Array(16).fill(null);
  other.devices = [];
  other.deviceOrder = [];
  other.mappings = [];
  other.pins = [];
  other.variations = [];
  other.assets[0].width += 1;
  expect(() =>
    validateLibrary({ ...emptyLibrary(), racks: [r, other] }),
  ).toThrow("Conflicting metadata");
});
