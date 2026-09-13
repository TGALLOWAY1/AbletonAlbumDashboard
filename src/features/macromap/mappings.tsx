"use client";
import { useState } from "react";
import {
  type Rack,
  type Mapping,
  type Endpoint,
  type Parameter,
  macroLabel,
  parameterFor,
  targetKey,
} from "./model";
import {
  availability,
  createMapping,
  endpointInput,
  endpointText,
  formatValue,
  mappingWarnings,
  parseEndpoint,
  previewMapping,
} from "./mapping-domain";
import { Action, Field, MacroGrid, Modal } from "./ui";
import { type EditRack } from "./macros";
import { useDraft } from "./drafts";
import { useToast } from "@/components/toast";
export function ParameterSelector({
  rack,
  initialDevice,
  selected,
  edit,
  close,
  add,
  open,
}: {
  rack: Rack;
  initialDevice: string | null;
  selected: string | null;
  edit: EditRack;
  close: () => void;
  add: () => void;
  open: (id: string) => void;
}) {
  const [deviceId, setDeviceId] = useState(
      initialDevice ?? rack.deviceOrder[0] ?? "",
    ),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [macroId, setMacroId] = useState(
      selected ?? rack.slots.find(Boolean) ?? "",
    );
  const [duplicate, setDuplicate] = useState<Mapping | null>(null);
  const d = rack.devices.find((d) => d.id === deviceId);
  const parameters =
    d?.definition.parameters
      .filter((p) =>
        `${p.name} ${p.aliases.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      )
      .filter((p) => {
        const assigned = rack.mappings.some(
          (m) => m.target.deviceId === d.id && m.target.parameterId === p.id,
        );
        return filter === "all" || (filter === "mapped" ? assigned : !assigned);
      }) ?? [];
  async function assign(p: Parameter) {
    const target = { deviceId, moduleInstancePath: [], parameterId: p.id };
    const existing = rack.mappings.find(
      (m) => targetKey(m.target) === targetKey(target),
    );
    if (existing) {
      setDuplicate(existing);
      return;
    }
    let id = "";
    const ok = await edit((r) => {
      id = createMapping(r, macroId, target).id;
    });
    if (ok) open(id);
  }
  return (
    <Modal
      title="Map a parameter"
      description="Select a macro and a parameter from an independent device instance. Unknown endpoints can be saved for later."
      close={close}
    >
      <MacroGrid
        rack={rack}
        selected={macroId}
        compact
        select={(slot) => {
          const id = rack.slots[slot];
          if (id) setMacroId(id);
        }}
      />
      {!macroId && (
        <p className="mm-warning">
          Create a named macro in Macros before assigning a parameter.
        </p>
      )}
      <div className="mm-row">
        <Field label="Effect instance">
          <select
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
          >
            {rack.deviceOrder.map((id) => (
              <option key={id} value={id}>
                {rack.devices.find((d) => d.id === id)!.nickname}
              </option>
            ))}
          </select>
        </Field>
        <Action onClick={add}>+ Add effect</Action>
      </div>
      <div className="mm-row">
        <Field label="Find parameter">
          <input
            placeholder="Name, label or alias"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <Field label="Assignments">
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All</option>
            <option value="mapped">Mapped</option>
            <option value="unmapped">Unmapped</option>
          </select>
        </Field>
      </div>
      <div className="mm-parameter-list">
        {[...new Set(parameters.map((p) => p.group))].map((group) => (
          <section key={group}>
            <h3 className="mm-eyebrow">{group}</h3>
            {parameters
              .filter((p) => p.group === group)
              .map((p) => {
                const mapping = rack.mappings.find(
                  (m) =>
                    m.target.deviceId === deviceId &&
                    m.target.parameterId === p.id,
                );
                const warnings = d ? availability(d, p) : [];
                return (
                  <button
                    className="mm-parameter"
                    key={p.id}
                    disabled={!macroId}
                    onClick={() => void assign(p)}
                  >
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        {p.type} · {p.unit ?? "unit unknown"} ·{" "}
                        {mapping
                          ? macroLabel(rack, mapping.macroId)
                          : "Unmapped"}
                      </small>
                      {warnings.length > 0 && (
                        <small>Needs review · {warnings[0]}</small>
                      )}
                    </span>
                    <span>+</span>
                  </button>
                );
              })}
          </section>
        ))}
        {!parameters.length && (
          <p className="mm-help">
            No matching parameters. Add an effect or change your search.
          </p>
        )}
      </div>
      {duplicate && (
        <div className="mm-warning">
          <p>Already assigned to {macroLabel(rack, duplicate.macroId)}.</p>
          <div className="mm-row">
            <Action
              onClick={() =>
                void edit((r) => {
                  r.mappings.find((m) => m.id === duplicate.id)!.macroId =
                    macroId;
                }).then((ok) => {
                  if (ok) open(duplicate.id);
                })
              }
            >
              Move assignment
            </Action>
            <Action onClick={() => open(duplicate.id)}>Open existing</Action>
            <Action onClick={() => setDuplicate(null)}>Cancel</Action>
          </div>
        </div>
      )}
    </Modal>
  );
}
type EndpointDraft = { spec: Endpoint; raw: string };
function EndpointField({
  label,
  p,
  value,
  change,
}: {
  label: string;
  p: Parameter;
  value: EndpointDraft;
  change: (value: EndpointDraft) => void;
}) {
  const kind =
    value.spec.kind === "inherit" ? value.spec.bound : value.spec.kind;
  return (
    <div>
      <Field label={label}>
        <select
          value={kind}
          onChange={(e) =>
            change({
              raw: value.raw,
              spec:
                e.target.value === "minimum" || e.target.value === "maximum"
                  ? { kind: "inherit", bound: e.target.value }
                  : e.target.value === "unresolved"
                    ? { kind: "unresolved", note: "Set in Live" }
                    : { kind: "explicit", value: { kind: "number", value: 0 } },
            })
          }
        >
          <option value="minimum">Device minimum</option>
          <option value="maximum">Device maximum</option>
          <option value="explicit">Custom endpoint</option>
          <option value="unresolved">Unresolved</option>
        </select>
      </Field>
      {kind === "explicit" ? (
        <Field label={`${label} value`}>
          {p.type === "boolean" ? (
            <select
              required
              value={value.raw}
              onChange={(e) => change({ ...value, raw: e.target.value })}
            >
              <option value="">Choose…</option>
              <option value="false">Off</option>
              <option value="true">On</option>
            </select>
          ) : p.type === "enum" ? (
            <select
              required
              value={value.raw}
              onChange={(e) => change({ ...value, raw: e.target.value })}
            >
              <option value="">Choose…</option>
              {p.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              required
              placeholder={p.unit ?? "Unit unknown"}
              value={value.raw}
              onChange={(e) => change({ ...value, raw: e.target.value })}
            />
          )}
        </Field>
      ) : (
        <p className="mm-help">{endpointText(p, value.spec)}</p>
      )}
    </div>
  );
}
export function MappingEditor({
  rack,
  mapping,
  edit,
  close,
  removed,
}: {
  rack: Rack;
  mapping: Mapping;
  edit: EditRack;
  close: () => void;
  removed: () => void;
}) {
  const { device, parameter: p } = parameterFor(rack, mapping.target);
  const [draft, setDraft, clearDraft] = useDraft(`mapping:${mapping.id}`, {
    min: {
      spec: mapping.minimum,
      raw: endpointInput(mapping.minimum),
    } as EndpointDraft,
    max: {
      spec: mapping.maximum,
      raw: endpointInput(mapping.maximum),
    } as EndpointDraft,
    macroId: mapping.macroId,
    preview: mapping.preview,
    notes: mapping.notes,
  });
  const { min, max, macroId, preview, notes } = draft;
  const setMin = (min: EndpointDraft) => setDraft({ ...draft, min }),
    setMax = (max: EndpointDraft) => setDraft({ ...draft, max }),
    setMacroId = (macroId: string) => setDraft({ ...draft, macroId }),
    setPreview = (preview: Mapping["preview"]) =>
      setDraft({ ...draft, preview }),
    setNotes = (notes: string) => setDraft({ ...draft, notes });
  const { toast } = useToast();
  function endpoint(d: EndpointDraft, bound: "minimum" | "maximum") {
    if (d.spec.kind !== "explicit") return d.spec;
    if (!d.raw.trim())
      throw new Error(
        "Enter the custom endpoint or choose an inherited endpoint",
      );
    return parseEndpoint(d.raw, p, bound);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const minimum = endpoint(min, "minimum"),
        maximum = endpoint(max, "maximum");
      const ok = await edit((r) =>
        Object.assign(r.mappings.find((m) => m.id === mapping.id)!, {
          macroId,
          minimum,
          maximum,
          preview,
          notes,
        }),
      );
      if (ok) {
        clearDraft();
        close();
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Invalid mapping");
    }
  }
  return (
    <Modal
      title={`${device.nickname} · ${p.name}`}
      description={`${p.group} / ${p.type}. Definition ${device.definition.revision} is pinned to this design.`}
      close={close}
    >
      <form onSubmit={submit}>
        <MacroGrid
          rack={rack}
          selected={macroId}
          compact
          select={(slot) => {
            const id = rack.slots[slot];
            if (id) setMacroId(id);
          }}
        />
        <p className="mm-help">
          Legal device range: {formatValue(p.minimum, p)} →{" "}
          {formatValue(p.maximum, p)}. Factory default:{" "}
          {formatValue(p.default, p)}.
        </p>
        <div className="mm-two-fields">
          <EndpointField
            label="At macro minimum"
            p={p}
            value={min}
            change={setMin}
          />
          <EndpointField
            label="At macro maximum"
            p={p}
            value={max}
            change={setMax}
          />
        </div>
        <Action
          onClick={() => {
            setDraft({ ...draft, min: max, max: min });
          }}
        >
          Reverse endpoints
        </Action>
        <Field label="Preview fidelity">
          <select
            value={preview}
            onChange={(e) => setPreview(e.target.value as Mapping["preview"])}
          >
            <option value="endpoints-only">
              Endpoints only (native curve untested)
            </option>
            {p.type === "continuous" && (
              <>
                <option value="approximate-linear">Approximate · linear</option>
                <option value="approximate-log">
                  Approximate · positive logarithmic
                </option>
              </>
            )}
          </select>
        </Field>
        <Field label="Mapping notes">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <details>
          <summary>Evidence & unresolved fields</summary>
          <p className="mm-help">
            Host mappability: {p.hostMappable}. Native curve: untested.{" "}
            {p.unit === null ? "Unit unknown." : ""}
          </p>
          {p.evidence.map((e, i) => (
            <p className="mm-help" key={i}>
              {e.kind} · {e.section} · {e.checked}
              <br />
              Fields: {e.fields.join(", ")}
              <br />
              {/^https:\/\//.test(e.source) ? (
                <a href={e.source} target="_blank" rel="noreferrer">
                  Official source
                </a>
              ) : (
                e.source
              )}
            </p>
          ))}
        </details>
        <div className="mm-row mm-wrap">
          <Action primary type="submit">
            Save mapping
          </Action>
          <Action
            onClick={() => {
              clearDraft();
              close();
            }}
          >
            Cancel
          </Action>
          <Action
            onClick={() =>
              void edit((r) => {
                r.mappings = r.mappings.filter((m) => m.id !== mapping.id);
              }).then((ok) => {
                if (ok) {
                  clearDraft();
                  removed();
                }
              })
            }
          >
            Remove mapping
          </Action>
        </div>
      </form>
    </Modal>
  );
}
export function MappingRows({
  rack,
  mappings,
  open,
}: {
  rack: Rack;
  mappings: Mapping[];
  open: (id: string) => void;
}) {
  return (
    <div>
      {mappings.map((m) => {
        const { device, parameter } = parameterFor(rack, m.target),
          macro = rack.macros.find((x) => x.id === m.macroId)!;
        const warnings = mappingWarnings(rack, m);
        return (
          <button
            key={m.id}
            className="mm-mapping-row"
            onClick={() => open(m.id)}
          >
            <span className="mm-section-head">
              <strong>
                {device.nickname} · {parameter.name}
              </strong>
              <span className="mm-tag">
                M{rack.slots.indexOf(m.macroId) + 1}
              </span>
            </span>
            <span className="mm-help">
              {endpointText(parameter, m.minimum)} →{" "}
              {endpointText(parameter, m.maximum)}
            </span>
            <span className="mm-preview-value">
              {previewMapping(rack, m, macro.value)}
            </span>
            {warnings.length > 0 && (
              <span className="mm-review-text">
                Needs verification · {warnings.join(" · ")}
              </span>
            )}
          </button>
        );
      })}
      {!mappings.length && <p className="mm-help">No mappings in this view.</p>}
    </div>
  );
}
export function MappingsView({
  rack,
  selected,
  open,
  add,
}: {
  rack: Rack;
  selected: string | null;
  open: (id: string) => void;
  add: () => void;
}) {
  const [view, setView] = useState("macro"),
    [macroSet, setMacroSet] = useState<string[]>(selected ? [selected] : []),
    [deviceSet, setDeviceSet] = useState<string[]>([]);
  const toggle = (values: string[], id: string) =>
    values.includes(id) ? values.filter((x) => x !== id) : [...values, id];
  const filtered = rack.mappings.filter(
    (m) =>
      view !== "set" ||
      ((!macroSet.length || macroSet.includes(m.macroId)) &&
        (!deviceSet.length || deviceSet.includes(m.target.deviceId))),
  );
  const groups =
    view === "device"
      ? rack.deviceOrder.map((id) => ({
          id,
          label: rack.devices.find((d) => d.id === id)!.nickname,
          items: filtered.filter((m) => m.target.deviceId === id),
        }))
      : rack.slots
          .filter((id): id is string => !!id)
          .map((id) => ({
            id,
            label: macroLabel(rack, id),
            items: filtered.filter((m) => m.macroId === id),
          }));
  const branches = rack.mappings.filter((m) => m.macroId === selected);
  return (
    <section className="mm-panel">
      <div className="mm-section-head">
        <h2>Control mappings</h2>
        <Action primary onClick={add}>
          + Add mapping
        </Action>
      </div>
      <Field label="Group mappings">
        <select value={view} onChange={(e) => setView(e.target.value)}>
          <option value="macro">By macro</option>
          <option value="device">By device</option>
          <option value="set">Selected set</option>
        </select>
      </Field>
      {view === "set" && (
        <details open>
          <summary>
            Choose any macros and effects · {filtered.length} mappings
          </summary>
          <div className="mm-two-fields">
            <div>
              {rack.macros.map((m) => (
                <label className="mm-check" key={m.id}>
                  <input
                    type="checkbox"
                    checked={macroSet.includes(m.id)}
                    onChange={() => setMacroSet(toggle(macroSet, m.id))}
                  />
                  {macroLabel(rack, m.id)}
                </label>
              ))}
            </div>
            <div>
              {rack.devices.map((d) => (
                <label className="mm-check" key={d.id}>
                  <input
                    type="checkbox"
                    checked={deviceSet.includes(d.id)}
                    onChange={() => setDeviceSet(toggle(deviceSet, d.id))}
                  />
                  {d.nickname}
                </label>
              ))}
            </div>
          </div>
          <p className="mm-help">
            An empty selection includes all items of that type.
          </p>
        </details>
      )}
      {selected && branches.length > 0 && (
        <details>
          <summary>Selected macro · control relationship diagram</summary>
          <svg
            className="mm-diagram"
            viewBox={`0 0 600 ${Math.max(80, branches.length * 52)}`}
            role="img"
            aria-label={`Control mappings for ${macroLabel(rack, selected)}; not audio routing`}
          >
            <text x="8" y="25" fill="currentColor" fontSize="13">
              {macroLabel(rack, selected).slice(0, 25)}
            </text>
            {branches.map((m, i) => {
              const { device, parameter } = parameterFor(rack, m.target);
              const y = i * 52 + 25;
              return (
                <g key={m.id}>
                  <path
                    d={`M 180 25 C 235 25 235 ${y} 290 ${y}`}
                    fill="none"
                    stroke="var(--mm-accent)"
                    strokeWidth="2"
                  />
                  <rect
                    x="290"
                    y={y - 18}
                    width="302"
                    height="38"
                    rx="4"
                    fill="var(--mm-muted)"
                  />
                  <text x="302" y={y + 4} fill="currentColor" fontSize="12">
                    {`${device.nickname} / ${parameter.name}`.slice(0, 43)}
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="mm-help">
            Control relationships. Open a matching row below to edit.
          </p>
        </details>
      )}
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <section key={g.id}>
            <h3 className="mm-group-title">{g.label}</h3>
            <MappingRows rack={rack} mappings={g.items} open={open} />
          </section>
        ))}
      {!filtered.length && <p className="mm-help">No mappings in this view.</p>}
    </section>
  );
}
