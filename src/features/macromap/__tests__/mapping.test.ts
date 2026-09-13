import { describe, it, expect } from "vitest";
import { CATALOG, parameter } from "../catalog";
import { createRack, createMacro, moveMacro } from "../commands";
import {
  addDevice,
  createMapping,
  duplicateDevice,
  deleteDevice,
  parseEndpoint,
  resolveEndpoint,
  previewMapping,
  mappingWarnings,
} from "../mapping-domain";
import { buildMarkdown } from "../build-domain";
import { emptyLibrary, validateLibrary } from "../model";
function fixture() {
  const r = createRack("Bass Movement"),
    m = createMacro(r, 2, "Growl"),
    d = addDevice(r, CATALOG[0], "Utility Pre"),
    mapping = createMapping(r, m.id, {
      deviceId: d.id,
      moduleInstancePath: [],
      parameterId: "gain",
    });
  return { r, m, d, mapping };
}
describe("truthful catalog and mappings", () => {
  it("validates every bundled field and never claims native calibration", () => {
    const r = createRack("Catalog");
    CATALOG.forEach((d) => addDevice(r, d, d.product));
    validateLibrary({ ...emptyLibrary(), racks: [r] });
    expect(
      CATALOG.flatMap((d) => d.parameters).every(
        (p) =>
          p.nativeAdapter === null &&
          p.hostMappable === "unknown" &&
          p.default === null,
      ),
    ).toBe(true);
  });
  it("inherits pinned special bounds and swaps complete endpoint specifications", () => {
    const { r, d, mapping } = fixture();
    expect(
      resolveEndpoint(d.definition.parameters[0], mapping.minimum),
    ).toEqual({ kind: "special", token: "negative-infinity" });
    [mapping.minimum, mapping.maximum] = [mapping.maximum, mapping.minimum];
    expect(buildMarkdown(r)).toContain("At macro minimum: 35 dB");
    expect(previewMapping(r, mapping, 0.5)).toContain("Endpoints only");
  });
  it("parses compatible units, validates boolean and rejects invalid bounds", () => {
    const p = parameter("p", "Synthetic", "Test", "Synthetic", {
      unit: "Hz",
      minimum: { kind: "number", value: 50 },
      maximum: { kind: "number", value: 10000 },
    });
    expect(parseEndpoint("2.8 kHz", p, "minimum")).toEqual({
      kind: "explicit",
      value: { kind: "number", value: 2800 },
    });
    expect(() => parseEndpoint("2 dB", p, "minimum")).toThrow();
    expect(() => parseEndpoint("NaN", p, "minimum")).toThrow();
    expect(() => parseEndpoint("30000", p, "minimum")).toThrow();
    const bool = CATALOG[0].parameters[1];
    expect(parseEndpoint("Off", bool, "minimum")).toEqual({
      kind: "explicit",
      value: { kind: "boolean", value: false },
    });
    expect(() => parseEndpoint("50", bool, "minimum")).toThrow();
  });
  it("keeps unknown endpoints unknown and identities independent", () => {
    const { r, m } = fixture();
    const d = addDevice(r, CATALOG[2], "Saturator");
    const map = createMapping(r, m.id, {
      deviceId: d.id,
      moduleInstancePath: [],
      parameterId: "drive",
    });
    expect(resolveEndpoint(d.definition.parameters[0], map.maximum)).toBeNull();
    expect(() => createMapping(r, m.id, map.target)).toThrow();
    const copy = duplicateDevice(r, d.id, true);
    expect(
      r.mappings.filter((x) => x.target.deviceId === copy.id),
    ).toHaveLength(1);
    deleteDevice(r, d.id);
    expect(r.mappings.some((x) => x.target.deviceId === copy.id)).toBe(true);
    moveMacro(r, m.id, 5);
    expect(buildMarkdown(r)).toContain("M6 · Growl");
  });
  it("marks incompatible filter modes for review without changing endpoints", () => {
    const { r, m } = fixture();
    const d = addDevice(r, CATALOG[1], "Filter");
    d.config["filter-type"] = "Low-pass";
    const map = createMapping(r, m.id, {
      deviceId: d.id,
      moduleInstancePath: [],
      parameterId: "freq",
    });
    d.config["filter-type"] = "Vowel";
    expect(mappingWarnings(r, map).join(" ")).toContain("Inactive");
    expect(map.minimum).toEqual({ kind: "inherit", bound: "minimum" });
  });
  it("restricts approximate math to explicit continuous numeric domains", () => {
    const { r, d, mapping } = fixture();
    d.definition.parameters[0] = parameter(
      "gain",
      "Synthetic",
      "Test",
      "Synthetic",
      {
        unit: "",
        minimum: { kind: "number", value: 0 },
        maximum: { kind: "number", value: 10000 },
      },
    );
    mapping.minimum = { kind: "explicit", value: { kind: "number", value: 0 } };
    mapping.maximum = {
      kind: "explicit",
      value: { kind: "number", value: 10 },
    };
    mapping.preview = "approximate-linear";
    expect(previewMapping(r, mapping, 0.5)).toBe("Approximate · 5");
    mapping.minimum.value = { kind: "number", value: 100 };
    mapping.maximum.value = { kind: "number", value: 10000 };
    mapping.preview = "approximate-log";
    expect(previewMapping(r, mapping, 0.5)).toBe("Approximate · 1000");
  });
});
it("numeric Time is not confused with the LFO mode selector", () => {
  const r = createRack("A"),
    m = createMacro(r, 0, "Time"),
    d = addDevice(r, CATALOG[1], "Filter");
  d.config["lfo-time"] = "Time";
  const map = createMapping(r, m.id, {
    deviceId: d.id,
    moduleInstancePath: [],
    parameterId: "lfo-time",
  });
  expect(mappingWarnings(r, map).join(" ")).not.toContain(
    "Configuration is mapped",
  );
});
it("fine endpoint changes invalidate a checked instruction", () => {
  const r = createRack("A"),
    m = createMacro(r, 0, "Gain"),
    d = addDevice(r, CATALOG[0], "Gain"),
    map = createMapping(r, m.id, {
      deviceId: d.id,
      moduleInstancePath: [],
      parameterId: "gain",
    });
  map.minimum = { kind: "explicit", value: { kind: "number", value: 0.00001 } };
  const before = buildMarkdown(r);
  map.minimum.value = { kind: "number", value: 0.00002 };
  expect(buildMarkdown(r)).not.toBe(before);
});
