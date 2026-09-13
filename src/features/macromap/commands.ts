import {
  type Library,
  type Rack,
  type Macro,
  uid,
  validateLibrary,
} from "./model";
export type Command = (library: Library) => void;
export function runCommand(state: Library, command: Command): Library {
  const next = structuredClone(state);
  command(next);
  return validateLibrary(next);
}
export function createRack(name: string): Rack {
  return {
    id: uid(),
    name,
    notes: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    slots: Array(16).fill(null),
    macros: [],
    devices: [],
    deviceOrder: [],
    mappings: [],
    variations: [],
    assets: [],
    pins: [],
    checkpoints: {},
  };
}
export function createMacro(r: Rack, slot: number, name: string): Macro {
  if (!Number.isInteger(slot) || slot < 0 || slot > 15 || r.slots[slot])
    throw new Error("Choose an empty slot");
  const m: Macro = {
    id: uid(),
    name,
    shortLabel: "",
    category: "",
    notes: "",
    intent: "",
    lowLabel: "",
    highLabel: "",
    defaultValue: 0,
    value: 0,
  };
  r.macros.push(m);
  r.slots[slot] = m.id;
  return m;
}
export function moveMacro(r: Rack, id: string, slot: number) {
  const from = r.slots.indexOf(id);
  if (from < 0 || !Number.isInteger(slot) || slot < 0 || slot > 15)
    throw new Error("Invalid macro position");
  [r.slots[from], r.slots[slot]] = [r.slots[slot], r.slots[from]];
}
export function clearMacro(r: Rack, id: string) {
  r.slots = r.slots.map((x) => (x === id ? null : x));
  r.macros = r.macros.filter((x) => x.id !== id);
  r.mappings = r.mappings.filter((x) => x.macroId !== id);
  for (const v of r.variations) delete v.values[id];
}
export function duplicateMacro(r: Rack, id: string) {
  const source = r.macros.find((m) => m.id === id);
  if (!source) throw new Error("Macro not found");
  const copy = createMacro(
    r,
    r.slots.indexOf(null),
    `${source.name.slice(0, 150)} copy`,
  );
  Object.assign(copy, source, { id: copy.id, name: copy.name });
}
// Asset bytes are immutable and safely shared by rack duplication; imports remap assets separately.
export function duplicateRack(source: Rack): Rack {
  const r = structuredClone(source);
  const map = new Map<string, string>();
  for (const item of [
    r,
    ...r.macros,
    ...r.devices,
    ...r.mappings,
    ...r.variations,
    ...r.pins,
  ])
    map.set(item.id, uid());
  const remap = (id: string) => map.get(id) ?? id;
  r.id = remap(r.id);
  r.name = `${r.name.slice(0, 150)} copy`;
  r.createdAt = r.updatedAt = new Date().toISOString();
  r.slots = r.slots.map((id) => (id ? remap(id) : null));
  r.deviceOrder = r.deviceOrder.map(remap);
  for (const m of r.macros) m.id = remap(m.id);
  for (const d of r.devices) d.id = remap(d.id);
  for (const m of r.mappings) {
    m.id = remap(m.id);
    m.macroId = remap(m.macroId);
    m.target.deviceId = remap(m.target.deviceId);
    m.target.moduleInstancePath = m.target.moduleInstancePath.map(remap);
  }
  for (const p of r.pins) {
    p.id = remap(p.id);
    p.target.deviceId = remap(p.target.deviceId);
    p.target.moduleInstancePath = p.target.moduleInstancePath.map(remap);
  }
  for (const v of r.variations) {
    v.id = remap(v.id);
    v.values = Object.fromEntries(
      Object.entries(v.values).map(([id, value]) => [remap(id), value]),
    );
  }
  r.checkpoints = {};
  return r;
}

export function exampleRack(): Rack {
  const r = createRack("Bass Movement · example");
  const names = [
    "Sub",
    "Body",
    "Growl",
    "Bite",
    "Width",
    "Air",
    "Space",
    "FX",
    "Motion",
    "Punch",
    "Crush",
    "Tone",
    "Freq",
    "Drive",
    "Glue",
    "Output",
  ];
  names.forEach((name, i) => {
    const m = createMacro(r, i, name);
    m.value = m.defaultValue = i === 2 ? 0.58 : 0;
  });
  r.notes =
    "Opt-in example layout. Add your own device instances and verify parameters against your version of Live.";
  return r;
}
