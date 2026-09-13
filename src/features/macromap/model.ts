import { z } from "zod";

const id = z.uuid();
const text = z.string().max(10000);
const name = z.string().trim().min(1).max(160);
const norm = z.number().finite().min(0).max(1);
export const valueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("number"), value: z.number().finite() }),
  z.object({ kind: z.literal("boolean"), value: z.boolean() }),
  z.object({ kind: z.literal("option"), optionId: name }),
  z.object({
    kind: z.literal("special"),
    token: z.literal("negative-infinity"),
  }),
]);
export const endpointSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("explicit"), value: valueSchema }),
  z.object({
    kind: z.literal("inherit"),
    bound: z.enum(["minimum", "maximum"]),
  }),
  z.object({ kind: z.literal("unresolved"), note: text }),
]);
const condition = z.object({
  key: name,
  values: z.array(name).min(1),
  reason: text,
});
export const parameterSchema = z.object({
  id: name,
  name,
  aliases: z.array(name),
  group: name,
  type: z.enum(["continuous", "stepped", "boolean", "enum", "unknown"]),
  unit: z.string().max(40).nullable(),
  minimum: valueSchema.nullable(),
  maximum: valueSchema.nullable(),
  options: z.array(z.object({ id: name, label: name })),
  step: z.number().positive().nullable(),
  default: valueSchema.nullable(),
  special: z.array(z.literal("negative-infinity")),
  conditions: z.array(condition),
  hostMappable: z.enum(["unknown", "yes", "no"]),
  // Imported adapters are inert strings. Only code-owned adapters could ever run.
  nativeAdapter: z.string().nullable(),
  evidence: z.array(
    z.object({
      fields: z.array(name),
      source: z.string().max(2000),
      section: text,
      checked: name,
      scope: name,
      kind: z.enum(["manual", "host-test", "custom"]),
    }),
  ),
});
export const definitionSchema = z.object({
  id: name,
  revision: name,
  vendor: name,
  product: name,
  versionScope: name,
  custom: z.boolean(),
  parameters: z.array(parameterSchema).max(1000),
  configurations: z.array(
    z.object({
      key: name,
      label: name,
      parameterId: name.optional(),
      options: z.array(name).min(1),
    }),
  ),
});
const macroSchema = z.object({
  id,
  name,
  shortLabel: z.string().max(16),
  category: text,
  notes: text,
  intent: text,
  lowLabel: text,
  highLabel: text,
  defaultValue: norm,
  value: norm,
});
const targetSchema = z.object({
  deviceId: id,
  moduleInstancePath: z.array(id).max(16),
  parameterId: name,
});
const deviceSchema = z.object({
  id,
  definition: definitionSchema,
  nickname: name,
  enabled: z.boolean(),
  config: z.record(z.string(), z.string()),
  notes: text,
  imageId: id.nullable(),
});
export const mappingSchema = z.object({
  id,
  macroId: id,
  target: targetSchema,
  minimum: endpointSchema,
  maximum: endpointSchema,
  preview: z.enum(["endpoints-only", "approximate-linear", "approximate-log"]),
  notes: text,
});
const assetMeta = z.object({
  id,
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  width: z.number().int().positive().max(2560),
  height: z.number().int().positive().max(2560),
  bytes: z.number().int().positive().max(10485760),
  revision: z.number().int().positive(),
  missing: z.boolean(),
});
const rackSchema = z.object({
  id,
  name,
  notes: text,
  createdAt: z.string(),
  updatedAt: z.string(),
  slots: z.array(id.nullable()).length(16),
  macros: z.array(macroSchema).max(16),
  deviceOrder: z.array(id).max(200),
  devices: z.array(deviceSchema).max(200),
  mappings: z.array(mappingSchema).max(3000),
  variations: z
    .array(z.object({ id, name, values: z.record(id, norm) }))
    .max(500),
  assets: z.array(assetMeta).max(200),
  pins: z
    .array(
      z.object({
        id,
        imageId: id,
        imageRevision: z.number().int().positive(),
        target: targetSchema,
        x: norm,
        y: norm,
        needsReview: z.boolean(),
      }),
    )
    .max(3000),
  checkpoints: z.record(
    z.string(),
    z.object({ fingerprint: text, checkedAt: z.string() }),
  ),
});
export const librarySchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative(),
  racks: z.array(rackSchema).max(500),
});
export type ParameterValue = z.infer<typeof valueSchema>;
export type Endpoint = z.infer<typeof endpointSchema>;
export type Parameter = z.infer<typeof parameterSchema>;
export type Definition = z.infer<typeof definitionSchema>;
export type Macro = z.infer<typeof macroSchema>;
export type Device = z.infer<typeof deviceSchema>;
export type Mapping = z.infer<typeof mappingSchema>;
export type Rack = z.infer<typeof rackSchema>;
export type Library = z.infer<typeof librarySchema>;
export type AssetMeta = z.infer<typeof assetMeta>;
export type Asset = AssetMeta & { blob: Blob; thumbnail: Blob };
export type Target = z.infer<typeof targetSchema>;
export const uid = () => crypto.randomUUID();
export const emptyLibrary = (): Library => ({
  schemaVersion: 1,
  revision: 0,
  racks: [],
});
export const targetKey = (t: Target) =>
  JSON.stringify([t.deviceId, t.moduleInstancePath, t.parameterId]);
export const macroLabel = (r: Rack, macroId: string) =>
  `M${r.slots.indexOf(macroId) + 1} · ${r.macros.find((m) => m.id === macroId)?.name ?? "Missing macro"}`;
export function parameterFor(r: Rack, target: Target) {
  const device = r.devices.find((d) => d.id === target.deviceId);
  const parameter = device?.definition.parameters.find(
    (p) => p.id === target.parameterId,
  );
  if (!device || !parameter || target.moduleInstancePath.length)
    throw new Error(
      "Unresolved parameter target; hosted modules are not supported by this release.",
    );
  return { device, parameter };
}
export function validValue(p: Parameter, v: ParameterValue): boolean {
  if (v.kind === "special") return p.special.includes(v.token);
  if (p.type === "boolean") return v.kind === "boolean";
  if (p.type === "enum")
    return v.kind === "option" && p.options.some((o) => o.id === v.optionId);
  if (v.kind !== "number" || p.type === "unknown") return false;
  if (p.minimum?.kind === "number" && v.value < p.minimum.value) return false;
  if (p.maximum?.kind === "number" && v.value > p.maximum.value) return false;
  if (p.type === "stepped") {
    if (!p.step) return false;
    const base = p.minimum?.kind === "number" ? p.minimum.value : 0;
    if (
      Math.abs(
        (v.value - base) / p.step - Math.round((v.value - base) / p.step),
      ) > 1e-7
    )
      return false;
  }
  return true;
}
export function validateLibrary(input: unknown): Library {
  const lib = librarySchema.parse(input);
  const ids = new Set<string>();
  const unique = (items: { id: string }[]) => {
    for (const item of items) {
      if (ids.has(item.id)) throw new Error("Duplicate entity ID");
      ids.add(item.id);
    }
  };
  unique(lib.racks);
  const assetMetadata = new Map<string, string>();
  for (const r of lib.racks) {
    for (const a of r.assets) {
      const metadata = JSON.stringify([
        a.mime,
        a.width,
        a.height,
        a.bytes,
        a.revision,
      ]);
      if (assetMetadata.has(a.id) && assetMetadata.get(a.id) !== metadata)
        throw new Error("Conflicting metadata for shared asset ID");
      assetMetadata.set(a.id, metadata);
    }
    unique([
      ...r.macros,
      ...r.devices,
      ...r.mappings,
      ...r.variations,
      ...r.pins,
    ]);
    const slotIds = r.slots.filter(Boolean);
    if (
      new Set(slotIds).size !== r.macros.length ||
      slotIds.length !== r.macros.length ||
      r.macros.some((m) => !slotIds.includes(m.id))
    )
      throw new Error("Macros must occupy exactly one of sixteen slots");
    if (
      new Set(r.deviceOrder).size !== r.devices.length ||
      r.deviceOrder.length !== r.devices.length ||
      r.devices.some((d) => !r.deviceOrder.includes(d.id))
    )
      throw new Error("Invalid device order");
    if (new Set(r.assets.map((a) => a.id)).size !== r.assets.length)
      throw new Error("Duplicate asset ID");
    for (const d of r.devices) {
      const pids = d.definition.parameters.map((p) => p.id);
      if (new Set(pids).size !== pids.length)
        throw new Error("Duplicate parameter ID");
      for (const p of d.definition.parameters) {
        if (new Set(p.options.map((o) => o.id)).size !== p.options.length)
          throw new Error("Duplicate option ID");
        if (
          p.minimum?.kind === "number" &&
          p.maximum?.kind === "number" &&
          p.minimum.value > p.maximum.value
        )
          throw new Error("Invalid definition bounds");
        for (const v of [p.minimum, p.maximum, p.default])
          if (v && !validValue(p, v))
            throw new Error("Invalid definition value");
        for (const c of p.conditions)
          if (
            !d.definition.configurations.some(
              (cfg) =>
                cfg.key === c.key &&
                c.values.every((v) => cfg.options.includes(v)),
            )
          )
            throw new Error("Unresolved configuration condition");
      }
      for (const c of d.definition.configurations)
        if (c.parameterId && !pids.includes(c.parameterId))
          throw new Error("Unresolved configuration parameter");
      for (const [key, value] of Object.entries(d.config))
        if (
          !d.definition.configurations.some(
            (c) => c.key === key && c.options.includes(value),
          )
        )
          throw new Error("Invalid device configuration");
      if (d.imageId && !r.assets.some((a) => a.id === d.imageId))
        throw new Error("Missing image metadata");
    }
    const targets = new Set<string>();
    for (const m of r.mappings) {
      if (!r.macros.some((x) => x.id === m.macroId))
        throw new Error("Dangling mapping macro");
      const { parameter } = parameterFor(r, m.target);
      const key = targetKey(m.target);
      if (targets.has(key)) throw new Error("Target already assigned");
      targets.add(key);
      for (const e of [m.minimum, m.maximum])
        if (e.kind === "explicit" && !validValue(parameter, e.value))
          throw new Error("Endpoint outside parameter domain");
    }
    for (const v of r.variations)
      if (Object.keys(v.values).some((k) => !r.macros.some((m) => m.id === k)))
        throw new Error("Dangling variation macro");
    for (const p of r.pins) {
      const { device } = parameterFor(r, p.target);
      const a = r.assets.find((a) => a.id === p.imageId);
      if (!a || device.imageId !== a.id || a.revision !== p.imageRevision)
        throw new Error("Invalid pin image reference");
    }
  }
  return lib;
}
