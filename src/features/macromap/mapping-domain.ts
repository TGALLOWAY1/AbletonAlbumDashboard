import {
  type Definition,
  type Device,
  type Rack,
  type Mapping,
  type Parameter,
  type Endpoint,
  type ParameterValue,
  type Target,
  uid,
  parameterFor,
  validValue,
  targetKey,
} from "./model";
export function addDevice(
  r: Rack,
  definition: Definition,
  nickname: string,
): Device {
  const d: Device = {
    id: uid(),
    definition: structuredClone(definition),
    nickname: nickname || definition.product,
    enabled: true,
    config: {},
    notes: "",
    imageId: null,
  };
  r.devices.push(d);
  r.deviceOrder.push(d.id);
  return d;
}
export function deleteDevice(r: Rack, id: string) {
  r.devices = r.devices.filter((d) => d.id !== id);
  r.deviceOrder = r.deviceOrder.filter((d) => d !== id);
  r.mappings = r.mappings.filter((m) => m.target.deviceId !== id);
  r.pins = r.pins.filter((p) => p.target.deviceId !== id);
}
export function reorderDevice(r: Rack, id: string, delta: number) {
  const i = r.deviceOrder.indexOf(id),
    to = i + delta;
  if (i < 0 || to < 0 || to >= r.deviceOrder.length) return;
  [r.deviceOrder[i], r.deviceOrder[to]] = [r.deviceOrder[to], r.deviceOrder[i]];
}
export function duplicateDevice(r: Rack, id: string, copyAssignments = false) {
  const source = r.devices.find((d) => d.id === id)!;
  const d = {
    ...structuredClone(source),
    id: uid(),
    nickname: `${source.nickname.slice(0, 150)} copy`,
  };
  r.devices.push(d);
  r.deviceOrder.splice(r.deviceOrder.indexOf(id) + 1, 0, d.id);
  for (const p of r.pins.filter((p) => p.target.deviceId === id))
    r.pins.push({
      ...structuredClone(p),
      id: uid(),
      target: { ...p.target, deviceId: d.id },
    });
  if (copyAssignments)
    for (const m of r.mappings.filter((m) => m.target.deviceId === id))
      r.mappings.push({
        ...structuredClone(m),
        id: uid(),
        target: { ...m.target, deviceId: d.id },
      });
  return d;
}
export function createMapping(
  r: Rack,
  macroId: string,
  target: Target,
): Mapping {
  parameterFor(r, target);
  if (r.mappings.some((m) => targetKey(m.target) === targetKey(target)))
    throw new Error(
      "Target already assigned. Move or open its existing assignment.",
    );
  if (!r.macros.some((m) => m.id === macroId))
    throw new Error("Choose a macro first");
  const m: Mapping = {
    id: uid(),
    macroId,
    target,
    minimum: { kind: "inherit", bound: "minimum" },
    maximum: { kind: "inherit", bound: "maximum" },
    preview: "endpoints-only",
    notes: "",
  };
  r.mappings.push(m);
  return m;
}
export function resolveEndpoint(
  p: Parameter,
  e: Endpoint,
): ParameterValue | null {
  return e.kind === "explicit"
    ? e.value
    : e.kind === "inherit"
      ? p[e.bound]
      : null;
}
export function formatValue(v: ParameterValue | null, p: Parameter): string {
  if (!v) return "Unresolved";
  if (v.kind === "special") return "−∞ dB";
  if (v.kind === "boolean") return v.value ? "On" : "Off";
  if (v.kind === "option")
    return p.options.find((o) => o.id === v.optionId)?.label ?? v.optionId;
  return `${Number(v.value.toPrecision(10))}${p.unit === null ? " (unit unknown)" : p.unit ? ` ${p.unit}` : ""}`;
}
export function endpointText(p: Parameter, e: Endpoint) {
  const value = formatValue(resolveEndpoint(p, e), p);
  return e.kind === "inherit" ? `${value} · device ${e.bound}` : value;
}
export function parseEndpoint(
  raw: string,
  p: Parameter,
  bound: "minimum" | "maximum",
): Endpoint {
  const value = raw.trim();
  if (!value) return { kind: "inherit", bound };
  let v: ParameterValue;
  if (["-inf", "-infinity", "−∞", "-∞"].includes(value.toLowerCase()))
    v = { kind: "special", token: "negative-infinity" };
  else if (p.type === "boolean") {
    if (!["true", "false", "on", "off"].includes(value.toLowerCase()))
      throw new Error("Choose On or Off");
    v = {
      kind: "boolean",
      value: ["true", "on"].includes(value.toLowerCase()),
    };
  } else if (p.type === "enum") v = { kind: "option", optionId: value };
  else {
    const match = value.match(
      /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([^\d\s]*)$/i,
    );
    if (!match) throw new Error("Enter a finite number with a compatible unit");
    let number = Number(match[1]);
    const unit = match[2];
    if (unit && unit.toLowerCase() !== (p.unit ?? "").toLowerCase()) {
      if (p.unit === "Hz" && unit.toLowerCase() === "khz") number *= 1000;
      else if (p.unit === "s" && unit.toLowerCase() === "ms") number /= 1000;
      else if (p.unit === "ms" && unit.toLowerCase() === "s") number *= 1000;
      else
        throw new Error(
          `Unit is ${p.unit ?? "unknown"}; ${unit} cannot be converted.`,
        );
    }
    v = { kind: "number", value: number };
  }
  if (!validValue(p, v) || (v.kind === "number" && !Number.isFinite(v.value)))
    throw new Error("Value is outside the documented parameter domain");
  return { kind: "explicit", value: v };
}
export function endpointInput(e: Endpoint) {
  if (e.kind !== "explicit") return "";
  const v = e.value;
  return v.kind === "number"
    ? String(v.value)
    : v.kind === "special"
      ? "-inf"
      : v.kind === "boolean"
        ? String(v.value)
        : v.optionId;
}
export function availability(d: Device, p: Parameter): string[] {
  return p.conditions
    .filter((c) => !c.values.includes(d.config[c.key]))
    .map(
      (c) =>
        `${d.config[c.key] ? "Inactive" : "Configuration unresolved"}: ${c.reason}`,
    );
}
export function mappingWarnings(r: Rack, m: Mapping): string[] {
  const { device: d, parameter: p } = parameterFor(r, m.target),
    warnings = availability(d, p);
  if (p.hostMappable !== "yes")
    warnings.push(
      p.hostMappable === "no"
        ? "Not host-mappable"
        : "Host mappability unverified",
    );
  if (p.unit === null && p.type !== "boolean" && p.type !== "enum")
    warnings.push("Unit unknown");
  if (!resolveEndpoint(p, m.minimum) || !resolveEndpoint(p, m.maximum))
    warnings.push("Unresolved endpoint(s)");
  if (p.minimum === null || p.maximum === null)
    warnings.push("Legal domain only partially documented");
  if (d.definition.custom)
    warnings.push("Custom definition — verify in your device");
  // A mapped switch that is also a planning configuration can invalidate dependent targets.
  for (const c of p.conditions)
    if (
      r.mappings.some(
        (other) =>
          other.target.deviceId === d.id &&
          other.target.parameterId ===
            d.definition.configurations.find((cfg) => cfg.key === c.key)
              ?.parameterId,
      )
    )
      warnings.push(
        "Configuration is mapped: dynamic availability needs review",
      );
  return [...new Set(warnings)];
}
export function previewMapping(r: Rack, m: Mapping, t: number): string {
  const { device, parameter: p } = parameterFor(r, m.target),
    a = resolveEndpoint(p, m.minimum),
    b = resolveEndpoint(p, m.maximum);
  if (availability(device, p).length) return "Needs review · configuration";
  const endpoints = `${formatValue(a, p)} → ${formatValue(b, p)}`;
  if (a && b && JSON.stringify(a) === JSON.stringify(b))
    return `Fixed · ${formatValue(a, p)}`;
  if (
    m.preview !== "endpoints-only" &&
    p.type === "continuous" &&
    a?.kind === "number" &&
    b?.kind === "number"
  ) {
    if (m.preview === "approximate-log" && (a.value <= 0 || b.value <= 0))
      return `Endpoints only · logarithmic approximation requires positive endpoints`;
    const value =
      m.preview === "approximate-log"
        ? Math.exp(
            Math.log(a.value) + (Math.log(b.value) - Math.log(a.value)) * t,
          )
        : a.value + (b.value - a.value) * t;
    return `Approximate · ${formatValue({ kind: "number", value }, p)}`;
  }
  return `Endpoints only · ${endpoints} · ${Math.round(t * 100)}% progress`;
}
