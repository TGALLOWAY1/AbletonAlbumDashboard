"use client";
import { useState } from "react";
import { type Macro, type Rack, macroLabel } from "./model";
import { Action, Field, Knob, MacroGrid } from "./ui";
import { useDraft } from "./drafts";
import { clearMacro, duplicateMacro, moveMacro } from "./commands";
export type EditRack = (edit: (rack: Rack) => void) => Promise<boolean>;
export function MacroEditor({
  rack,
  macro,
  edit,
  mode,
  confirm,
  addMapping,
  children,
}: {
  rack: Rack;
  macro: Macro;
  edit: EditRack;
  mode: "Edit" | "Preview";
  confirm: (title: string, message: string, action: () => void) => void;
  addMapping?: () => void;
  children?: (previewValue: number) => React.ReactNode;
}) {
  const [draft, setDraft, clearDraft] = useDraft(`macro:${macro.id}`, macro);
  const [value, setValue] = useState(macro.value);
  const [display, setDisplay] = useState(100);
  const [move, setMove] = useState(false);
  const change = (field: keyof Macro, value: string | number) =>
    setDraft({ ...draft, [field]: value });
  const savePreview = () => {
    if (value !== macro.value)
      void edit((r) => {
        r.macros.find((m) => m.id === macro.id)!.value = value;
      });
  };
  return (
    <section className="mm-panel mm-inspector">
      <div className="mm-section-head">
        <div>
          <p className="mm-eyebrow">Selected macro</p>
          <h2>{macroLabel(rack, macro.id)}</h2>
        </div>
        <span className="mm-tag">{mode}</span>
      </div>
      {mode === "Preview" ? (
        <div className="mm-preview-editor">
          <Knob value={value} large />
          <Field label="Preview value">
            <input
              aria-label="Preview value"
              type="range"
              min="0"
              max="1"
              step="0.001"
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              onPointerUp={savePreview}
              onPointerCancel={savePreview}
              onKeyUp={savePreview}
              onBlur={savePreview}
            />
          </Field>
          <div className="mm-row">
            <Field label={display === 100 ? "Percent" : "0–127 display"}>
              <input
                type="number"
                min="0"
                max={display}
                step="any"
                value={Number((value * display).toFixed(3))}
                onChange={(e) =>
                  setValue(
                    Math.max(0, Math.min(1, Number(e.target.value) / display)),
                  )
                }
                onBlur={savePreview}
              />
            </Field>
            <Field label="Display">
              <select
                value={display}
                onChange={(e) => setDisplay(Number(e.target.value))}
              >
                <option value={100}>Percent</option>
                <option value={127}>0–127</option>
              </select>
            </Field>
          </div>
          <p className="mm-help">
            Visual design preview. Default:{" "}
            {Math.round(macro.defaultValue * 100)}%. {macro.lowLabel} →{" "}
            {macro.highLabel}
          </p>
          <Action
            onClick={() => {
              setValue(macro.defaultValue);
              void edit((r) => {
                r.macros.find((m) => m.id === macro.id)!.value =
                  macro.defaultValue;
              });
            }}
          >
            Reset to default
          </Action>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void edit((r) =>
              Object.assign(r.macros.find((m) => m.id === macro.id)!, draft, {
                value: macro.value,
              }),
            ).then((ok) => {
              if (ok) clearDraft();
            });
          }}
        >
          <div className="mm-macro-focus">
            <Knob value={macro.value} large />
            <div>
              <Field label="Macro name">
                <input
                  required
                  maxLength={160}
                  value={draft.name}
                  onChange={(e) => change("name", e.target.value)}
                />
              </Field>
              <div className="mm-row">
                <Field label="Short label">
                  <input
                    maxLength={16}
                    value={draft.shortLabel}
                    onChange={(e) => change("shortLabel", e.target.value)}
                  />
                </Field>
                <Field label="Default (%)">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={draft.defaultValue * 100}
                    onChange={(e) =>
                      change("defaultValue", Number(e.target.value) / 100)
                    }
                  />
                </Field>
              </div>
            </div>
          </div>
          <details>
            <summary>Intent & notes</summary>
            <div className="mm-row">
              <Field label="Low intent">
                <input
                  value={draft.lowLabel}
                  onChange={(e) => change("lowLabel", e.target.value)}
                />
              </Field>
              <Field label="High intent">
                <input
                  value={draft.highLabel}
                  onChange={(e) => change("highLabel", e.target.value)}
                />
              </Field>
            </div>
            <Field label="Category">
              <input
                value={draft.category}
                onChange={(e) => change("category", e.target.value)}
              />
            </Field>
            <Field label="Intent">
              <input
                value={draft.intent}
                onChange={(e) => change("intent", e.target.value)}
              />
            </Field>
            <Field label="Notes">
              <textarea
                value={draft.notes}
                onChange={(e) => change("notes", e.target.value)}
              />
            </Field>
          </details>
          <Action primary type="submit">
            Save macro
          </Action>
        </form>
      )}
      <div className="mm-row mm-wrap">
        <Action onClick={() => setMove(!move)}>
          {move ? "Cancel move" : "Move to slot…"}
        </Action>
        <Action
          disabled={!rack.slots.includes(null)}
          onClick={() => void edit((r) => duplicateMacro(r, macro.id))}
        >
          Duplicate
        </Action>
        <Action
          onClick={() =>
            confirm(
              "Clear macro?",
              `Remove ${rack.mappings.filter((m) => m.macroId === macro.id).length} mappings and this macro’s values from ${rack.variations.length} variations. Pins remain as parameter references. Undo restores everything.`,
              () => void edit((r) => clearMacro(r, macro.id)),
            )
          }
        >
          Clear
        </Action>
      </div>
      {move && (
        <div>
          <p className="mm-help">Choose a destination. Occupied slots swap.</p>
          <MacroGrid
            rack={rack}
            selected={macro.id}
            compact
            select={(slot) => {
              void edit((r) => moveMacro(r, macro.id, slot));
              setMove(false);
            }}
          />
        </div>
      )}
      {addMapping && (
        <div className="mm-section-head">
          <h3>Mapped parameters</h3>
          <Action primary onClick={addMapping}>
            + Add mapping
          </Action>
        </div>
      )}
      {children?.(mode === "Preview" ? value : macro.value)}
    </section>
  );
}
