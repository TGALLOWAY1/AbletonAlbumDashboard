"use client";
import { useState } from "react";
import { type Rack, uid, macroLabel } from "./model";
import { type EditRack } from "./macros";
import { Action, Field, MacroGrid, Modal } from "./ui";
export function snapshotValues(r: Rack) {
  return Object.fromEntries(r.macros.map((m) => [m.id, m.value]));
}
export function recallVariation(r: Rack, id: string) {
  const v = r.variations.find((v) => v.id === id);
  if (!v) throw new Error("Variation not found");
  for (const m of r.macros)
    if (v.values[m.id] !== undefined) m.value = v.values[m.id];
}
export function Variations({
  rack,
  edit,
  confirm,
  select,
  active,
  setActive,
}: {
  rack: Rack;
  edit: EditRack;
  confirm: (title: string, message: string, action: () => void) => void;
  select: (id: string) => void;
  active: string | null;
  setActive: (id: string) => void;
}) {
  const [compare, setCompare] = useState<string | null>(null),
    [naming, setNaming] = useState<{ id: string | null; name: string } | null>(
      null,
    );
  const activeVariation = rack.variations.find((v) => v.id === active),
    comparison = rack.variations.find((v) => v.id === compare);
  const modified =
    activeVariation &&
    rack.macros.some((m) => activeVariation.values[m.id] !== m.value);
  return (
    <section className="mm-panel mm-variations">
      <div className="mm-section-head">
        <div>
          <h2>Variations</h2>
          <p className="mm-help">Snapshot and recall macro preview values.</p>
        </div>
        <Action primary onClick={() => setNaming({ id: null, name: "" })}>
          + Save current
        </Action>
      </div>
      <div className="mm-variation-list">
        {rack.variations.map((v) => (
          <article
            className={`mm-variation ${active === v.id ? "mm-selected" : ""}`}
            key={v.id}
          >
            <Action
              onClick={() =>
                void edit((r) => recallVariation(r, v.id)).then((ok) => {
                  if (ok) setActive(v.id);
                })
              }
            >
              {v.name}
              {active === v.id ? (modified ? " · Modified" : " · Active") : ""}
            </Action>
            <div className="mm-row mm-wrap">
              <Action
                onClick={() => setCompare(compare === v.id ? null : v.id)}
              >
                Compare
              </Action>
              <Action onClick={() => setNaming({ id: v.id, name: v.name })}>
                Rename
              </Action>
              <Action
                onClick={() =>
                  void edit((r) => {
                    r.variations.push({
                      ...structuredClone(v),
                      id: uid(),
                      name: `${v.name.slice(0, 150)} copy`,
                    });
                  })
                }
              >
                Duplicate
              </Action>
              <Action
                onClick={() =>
                  confirm(
                    "Overwrite variation?",
                    `Replace the saved values in ${v.name} with current preview values. Undo is available.`,
                    () =>
                      void edit((r) => {
                        r.variations.find((x) => x.id === v.id)!.values =
                          snapshotValues(r);
                      }),
                  )
                }
              >
                Overwrite
              </Action>
              <Action
                onClick={() =>
                  confirm(
                    "Delete variation?",
                    `Delete ${v.name}. Macro defaults and current values stay as they are.`,
                    () =>
                      void edit((r) => {
                        r.variations = r.variations.filter(
                          (x) => x.id !== v.id,
                        );
                      }),
                  )
                }
              >
                Delete
              </Action>
            </div>
          </article>
        ))}
      </div>
      {!rack.variations.length && (
        <p className="mm-help">
          Save a starting point, a build, or a drop. Variations follow macro
          identities as you arrange them.
        </p>
      )}
      {activeVariation &&
        rack.macros.some((m) => activeVariation.values[m.id] === undefined) && (
          <p className="mm-review-text">
            This variation does not include newly added macros; their current
            values were kept.
          </p>
        )}
      {comparison && (
        <div className="mm-compare">
          <h3>Compare current → {comparison.name}</h3>
          <MacroGrid
            rack={{
              ...rack,
              macros: rack.macros.map((m) => ({
                ...m,
                value: comparison.values[m.id] ?? m.value,
              })),
            }}
            selected={null}
            compact
            select={(slot) => {
              const id = rack.slots[slot];
              if (id) select(id);
            }}
          />
          <ul>
            {rack.macros
              .filter((m) => comparison.values[m.id] !== m.value)
              .map((m) => (
                <li key={m.id}>
                  {macroLabel(rack, m.id)}: {(m.value * 100).toFixed(1)}% →{" "}
                  {comparison.values[m.id] === undefined
                    ? "Not included"
                    : `${(comparison.values[m.id] * 100).toFixed(1)}%`}
                </li>
              ))}
          </ul>
          {rack.macros.every((m) => comparison.values[m.id] === m.value) && (
            <p className="mm-help">No changed values.</p>
          )}
        </div>
      )}
      {naming && (
        <Modal
          title={naming.id ? "Rename variation" : "Save variation"}
          close={() => setNaming(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name"));
              void edit((r) => {
                if (naming.id)
                  r.variations.find((v) => v.id === naming.id)!.name = name;
                else {
                  const id = uid();
                  r.variations.push({ id, name, values: snapshotValues(r) });
                  setActive(id);
                }
              }).then((ok) => {
                if (ok) setNaming(null);
              });
            }}
          >
            <Field label="Variation name">
              <input
                name="name"
                required
                maxLength={160}
                defaultValue={naming.name}
              />
            </Field>
            <Action primary type="submit">
              Save variation
            </Action>
          </form>
        </Modal>
      )}
    </section>
  );
}
