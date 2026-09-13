"use client";
import { useState } from "react";
import {
  Grid2X2,
  Undo2,
  Redo2,
  ChevronLeft,
  SlidersHorizontal,
} from "lucide-react";
import { useWorkspace } from "./use-workspace";
import {
  createMacro,
  createRack,
  duplicateRack,
  moveMacro,
  exampleRack,
} from "./commands";
import { type Rack, type Asset } from "./model";
import { Action, Field, MacroGrid, Modal } from "./ui";
import { MacroEditor } from "./macros";
import { AddEffect, Chain } from "./chain";
import {
  ParameterSelector,
  MappingEditor,
  MappingRows,
  MappingsView,
} from "./mappings";
import { Build } from "./build";
import { Variations } from "./variations";
import { DeviceScreenshot } from "./screenshots";
import { TransferControls } from "./transfer-controls";
import { OfflineStatus } from "./offline";
import { useDraftCount, discardDrafts } from "./drafts";
import "./workspace.css";
export default function MacroMapWorkspace() {
  const store = useWorkspace();
  const draftCount = useDraftCount();
  const [rackId, setRackId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [activeVariations, setActiveVariations] = useState<
    Record<string, string>
  >({});
  const [mode, setMode] = useState<"Edit" | "Preview">("Edit");
  const [arrange, setArrange] = useState(false);
  const [tab, setTab] = useState("Macros");
  const [effectOpen, setEffectOpen] = useState(false);
  const [selector, setSelector] = useState<{ device: string | null } | null>(
    null,
  );
  const [mappingId, setMappingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    title: string;
    message: string;
    action: (value: string) => void;
    name?: string;
  } | null>(null);
  const rack = store.library.racks.find((r) => r.id === rackId);
  const macro = rack?.macros.find((m) => m.id === selected);
  const mapping = rack?.mappings.find((m) => m.id === mappingId);
  const openMapping = (id: string) => {
    setSelector(null);
    setMappingId(id);
  };
  const confirm = (title: string, message: string, action: () => void) =>
    setDialog({ title, message, action });
  async function edit(change: (r: Rack) => void, assets: Asset[] = []) {
    if (!rack) return false;
    return store.execute((lib) => {
      const r = lib.racks.find((r) => r.id === rack.id)!;
      change(r);
      r.updatedAt = new Date().toISOString();
    }, assets);
  }
  const openRack = (r: Rack) => {
    setRackId(r.id);
    setSelected(r.slots.find(Boolean) ?? null);
  };
  const newRack = () =>
    setDialog({
      title: "Create rack",
      message: "Start with sixteen empty macro slots.",
      name: "",
      action: (name) => {
        const r = createRack(name);
        void store
          .execute((l) => {
            l.racks.push(r);
          })
          .then((ok) => {
            if (ok) openRack(r);
          });
      },
    });
  function select(slot: number) {
    if (!rack) return;
    const id = rack.slots[slot];
    if (id) {
      setSelected(id);
      return;
    }
    setDialog({
      title: `Name macro ${slot + 1}`,
      message: "A name is all you need to start.",
      name: "",
      action: (name) =>
        void edit((r) => {
          const m = createMacro(r, slot, name);
          setSelected(m.id);
        }),
    });
  }
  return (
    <div className="mm">
      <header className="mm-header">
        <div className="mm-brand">
          <SlidersHorizontal size={25} />
          <div>
            <h1>MacroMap</h1>
            <p className="mm-eyebrow">Rack designer</p>
          </div>
        </div>
        <div className="mm-row">
          <span className="mm-save" role="status">
            {store.error || store.busy
              ? store.status
              : draftCount
                ? "Unsaved form changes"
                : store.status}
          </span>
          {rack && (
            <div className="mm-segment">
              {(["Edit", "Preview"] as const).map((m) => (
                <button
                  key={m}
                  aria-pressed={m === mode}
                  onClick={() => {
                    setMode(m);
                    setArrange(false);
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>
      {store.error && (
        <div role="alert" className="mm-warning">
          <p>{store.error}</p>
          <div className="mm-row">
            <Action disabled={!store.ready} onClick={() => void store.retry()}>
              Retry save
            </Action>
            {rack && (
              <Action onClick={() => void store.recoverAsCopy(rack.id)}>
                Save draft as new copy
              </Action>
            )}
            <Action
              disabled={!store.ready}
              onClick={() => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(store.library)], {
                    type: "application/json",
                  }),
                );
                a.download = "macromap-recovery.json";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              Export recovery JSON
            </Action>
            <Action
              onClick={() =>
                confirm(
                  "Reload saved library?",
                  "Export your unsaved draft first. Reloading discards that draft.",
                  () => void store.reload(),
                )
              }
            >
              Reload saved
            </Action>
          </div>
        </div>
      )}
      {draftCount > 0 && (
        <p className="mm-help">
          Form drafts are kept when switching views. Save in the editor to
          include them in backups.{" "}
          <button
            className="underline"
            onClick={() =>
              confirm(
                "Discard unsaved forms?",
                "Discard cached form edits. Saved designs remain unchanged.",
                () => {
                  discardDrafts();
                  setSelected(null);
                  setMappingId(null);
                },
              )
            }
          >
            Discard drafts
          </button>
        </p>
      )}
      <details className="mm-transfer-menu" open={!rack}>
        <summary>Backup &amp; import</summary>
        <TransferControls
          racks={rack ? [rack] : store.library.racks}
          load={store.loadAsset}
          restore={(staged) =>
            store.execute((lib) => {
              lib.racks.push(...staged.library.racks);
            }, staged.assets)
          }
        />
      </details>
      <fieldset
        disabled={store.busy || !store.ready || !!store.error}
        className="mm-workspace"
      >
        {!rack ? (
          <>
            <div className="mm-section-head">
              <div>
                <h2>Your racks</h2>
                <p className="mm-help">
                  Design the controls. Build the rack in Ableton.
                </p>
              </div>
              <Action primary onClick={newRack}>
                + New rack
              </Action>
            </div>
            {store.ready && !store.library.racks.length && (
              <section className="mm-empty">
                <Grid2X2 size={35} />
                <h2>Make room for your next idea.</h2>
                <p>
                  Sixteen macros, one intentional layout. Add effects and map
                  the parameters that shape your sound.
                </p>
                <Action primary onClick={newRack}>
                  Create your first rack
                </Action>
                <Action
                  onClick={() => {
                    const r = exampleRack();
                    void store
                      .execute((l) => {
                        l.racks.push(r);
                      })
                      .then((ok) => {
                        if (ok) openRack(r);
                      });
                  }}
                >
                  Load example rack
                </Action>
              </section>
            )}
            <div className="mm-library">
              {store.library.racks.map((r) => (
                <article className="mm-panel" key={r.id}>
                  <button className="mm-rack-open" onClick={() => openRack(r)}>
                    <h2>{r.name}</h2>
                    <p className="mm-eyebrow">
                      {r.macros.length} macros · {r.devices.length} effects ·{" "}
                      {r.mappings.length} mappings
                    </p>
                  </button>
                  <MacroGrid
                    rack={r}
                    selected={null}
                    compact
                    select={() => openRack(r)}
                  />
                  <div className="mm-row mm-wrap">
                    <Action
                      onClick={() =>
                        setDialog({
                          title: "Rename rack",
                          message: "Give this rack a useful name.",
                          name: r.name,
                          action: (name) =>
                            void store.execute((l) => {
                              l.racks.find((x) => x.id === r.id)!.name = name;
                            }),
                        })
                      }
                    >
                      Rename
                    </Action>
                    <Action
                      onClick={() =>
                        void store.execute((l) => {
                          l.racks.push(duplicateRack(r));
                        })
                      }
                    >
                      Duplicate
                    </Action>
                    <Action
                      onClick={() =>
                        confirm(
                          "Delete rack?",
                          `Remove ${r.name}, ${r.mappings.length} mappings and ${r.pins.length} pins from this library. Undo is available during this session.`,
                          () =>
                            void store.execute((l) => {
                              l.racks = l.racks.filter((x) => x.id !== r.id);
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
          </>
        ) : (
          <>
            <div className="mm-rack-bar">
              <Action
                onClick={() => setRackId(null)}
                aria-label="Back to rack library"
              >
                <ChevronLeft size={16} />
                Racks
              </Action>
              <div className="mm-rack-title">
                <h2>{rack.name}</h2>
                <p className="mm-eyebrow">
                  {rack.macros.length} macros · {rack.devices.length} effects ·{" "}
                  {rack.mappings.length} mappings
                </p>
              </div>
              <div className="mm-row">
                <Action
                  disabled={!store.canUndo}
                  aria-label="Undo"
                  onClick={() => void store.history("undo")}
                >
                  <Undo2 size={17} />
                </Action>
                <Action
                  disabled={!store.canRedo}
                  aria-label="Redo"
                  onClick={() => void store.history("redo")}
                >
                  <Redo2 size={17} />
                </Action>
              </div>
            </div>
            <nav className="mm-tabs" aria-label="MacroMap">
              {["Macros", "Chain", "Mappings", "Build"].map((t) => (
                <button
                  key={t}
                  aria-current={tab === t ? "page" : undefined}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </nav>
            <section className="mm-panel mm-overview">
              <div className="mm-section-head">
                <h2>Macro layout</h2>
                <Action
                  onClick={() => {
                    setArrange(!arrange);
                    setMode("Edit");
                  }}
                >
                  {arrange ? "Done arranging" : "Arrange"}
                </Action>
              </div>
              {arrange && (
                <p className="mm-help">
                  Drag to swap on desktop, or select a macro and use “Move to
                  slot…”.
                </p>
              )}
              <MacroGrid
                rack={rack}
                selected={selected}
                select={select}
                compact={tab !== "Macros"}
                arrange={arrange}
                move={(id, slot) => void edit((r) => moveMacro(r, id, slot))}
              />
            </section>
            {tab === "Macros" && (
              <div className="mm-macros-workspace">
                <div>
                  {macro ? (
                    <MacroEditor
                      key={`${macro.id}-${mode}-${store.library.revision}`}
                      rack={rack}
                      macro={macro}
                      edit={edit}
                      mode={mode}
                      confirm={confirm}
                      addMapping={() => setSelector({ device: null })}
                    >
                      {(value) => (
                        <MappingRows
                          rack={{
                            ...rack,
                            macros: rack.macros.map((m) =>
                              m.id === macro.id ? { ...m, value } : m,
                            ),
                          }}
                          mappings={rack.mappings.filter(
                            (m) => m.macroId === macro.id,
                          )}
                          open={openMapping}
                        />
                      )}
                    </MacroEditor>
                  ) : (
                    <section className="mm-empty mm-empty-small">
                      <h2>Start with a name.</h2>
                      <p>
                        Select any of the sixteen slots to create your first
                        macro.
                      </p>
                    </section>
                  )}
                </div>
                <Variations
                  rack={rack}
                  edit={edit}
                  confirm={confirm}
                  select={setSelected}
                  active={activeVariations[rack.id] ?? null}
                  setActive={(id) =>
                    setActiveVariations((previous) => ({
                      ...previous,
                      [rack.id]: id,
                    }))
                  }
                />
              </div>
            )}
            {tab === "Chain" && (
              <Chain
                rack={rack}
                edit={edit}
                add={() => setEffectOpen(true)}
                map={(id) => setSelector({ device: id })}
                confirm={confirm}
                renderImage={(d) => (
                  <DeviceScreenshot
                    rack={rack}
                    device={d}
                    load={store.loadAsset}
                    save={edit}
                    edit={edit}
                    openMapping={openMapping}
                  />
                )}
              />
            )}
            {tab === "Mappings" && (
              <MappingsView
                rack={rack}
                selected={selected}
                open={openMapping}
                add={() => setSelector({ device: null })}
              />
            )}
            {tab === "Build" && (
              <Build
                key={`${rack.id}-${store.library.revision}`}
                rack={rack}
                edit={edit}
              />
            )}
          </>
        )}
        {!rack && (
          <div className="mm-row">
            <Action
              disabled={!store.canUndo}
              onClick={() => void store.history("undo")}
            >
              Undo
            </Action>
            <Action
              disabled={!store.canRedo}
              onClick={() => void store.history("redo")}
            >
              Redo
            </Action>
          </div>
        )}
      </fieldset>
      <OfflineStatus />
      {rack && effectOpen && (
        <AddEffect
          rack={rack}
          save={edit}
          close={() => setEffectOpen(false)}
          added={(id, map) => {
            setEffectOpen(false);
            if (map) setSelector({ device: id });
          }}
        />
      )}
      {rack && selector && (
        <ParameterSelector
          rack={rack}
          initialDevice={selector.device}
          selected={selected}
          edit={edit}
          close={() => setSelector(null)}
          add={() => {
            setSelector(null);
            setEffectOpen(true);
          }}
          open={openMapping}
        />
      )}
      {rack && mapping && (
        <MappingEditor
          key={`${mapping.id}-${store.library.revision}`}
          rack={rack}
          mapping={mapping}
          edit={edit}
          close={() => setMappingId(null)}
          removed={() => setMappingId(null)}
        />
      )}
      {dialog && (
        <Modal
          title={dialog.title}
          description={dialog.message}
          close={() => setDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = String(
                new FormData(e.currentTarget).get("name") ?? "",
              ).trim();
              dialog.action(value);
              setDialog(null);
            }}
          >
            {dialog.name !== undefined && (
              <Field label="Name">
                <input
                  name="name"
                  required
                  autoFocus
                  maxLength={160}
                  defaultValue={dialog.name}
                />
              </Field>
            )}
            <div className="mm-row">
              <Action onClick={() => setDialog(null)}>Cancel</Action>
              <Action primary type="submit">
                {dialog.name !== undefined ? "Save" : "Confirm"}
              </Action>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
