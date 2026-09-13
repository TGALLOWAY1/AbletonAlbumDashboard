"use client";
import { useState } from "react";
import { type Rack, type Device, type Asset } from "./model";
import { CATALOG, customDefinition } from "./catalog";
import {
  addDevice,
  deleteDevice,
  duplicateDevice,
  reorderDevice,
} from "./mapping-domain";
import { Action, Field, Modal } from "./ui";
import { type EditRack } from "./macros";
import { ImagePicker, PendingImage } from "./screenshots";
import { prepareImage, attachImage } from "./images";
import { DeviceDetails } from "./device-details";
import { useToast } from "@/components/toast";
import { useReorderGesture } from "./reorder";
export function AddEffect({
  rack,
  save,
  close,
  added,
}: {
  rack: Rack;
  save: (edit: (r: Rack) => void, assets?: Asset[]) => Promise<boolean>;
  close: () => void;
  added: (id: string, map: boolean) => void;
}) {
  const [definitionId, setDefinitionId] = useState(CATALOG[0].id),
    [nickname, setNickname] = useState(""),
    [search, setSearch] = useState("");
  const [customName, setCustomName] = useState(""),
    [parameterName, setParameterName] = useState("");
  const [map, setMap] = useState(!!rack.macros.length);
  const [image, setImage] = useState<Asset | null>(null),
    [processing, setProcessing] = useState(false);
  const { toast } = useToast();
  async function accept(file: File) {
    setProcessing(true);
    try {
      setImage(await prepareImage(file));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Image failed");
    } finally {
      setProcessing(false);
    }
  }
  const definition = CATALOG.find((d) => d.id === definitionId);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const def = definition ?? customDefinition(customName, parameterName);
    let id = "";
    const ok = await save(
      (r) => {
        id = addDevice(r, def, nickname).id;
        if (image) attachImage(r, id, image);
      },
      image ? [image] : [],
    );
    if (ok) added(id, map);
  }
  return (
    <Modal
      title="Add effect"
      description="Choose a versioned definition or create a custom reference. Each effect is an independent instance."
      close={close}
    >
      <form onSubmit={submit}>
        <ImagePicker accept={(file) => void accept(file)}>
          {image && <PendingImage asset={image} />}
        </ImagePicker>
        {processing && <p role="status">Processing locally…</p>}
        <Field label="Search catalog">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Vendor or product"
          />
        </Field>
        <Field label="Device definition">
          <select
            value={definitionId}
            onChange={(e) => setDefinitionId(e.target.value)}
          >
            {CATALOG.filter((d) =>
              `${d.vendor} ${d.product}`
                .toLowerCase()
                .includes(search.toLowerCase()),
            ).map((d) => (
              <option key={d.id} value={d.id}>
                {d.vendor} · {d.product} (partial)
              </option>
            ))}
            <option value="custom">Custom / unidentified screenshot</option>
          </select>
        </Field>
        {definition ? (
          <p className="mm-help">
            {definition.versionScope}
            <br />
            Revision {definition.revision} · {definition.parameters.length}{" "}
            documented controls. Host mappability and native curves unverified.
          </p>
        ) : (
          <>
            <Field label="Custom device name">
              <input
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </Field>
            <Field label="First custom parameter">
              <input
                required
                value={parameterName}
                onChange={(e) => setParameterName(e.target.value)}
              />
            </Field>
            <p className="mm-help">
              Custom numeric reference; units and bounds remain unknown. Add
              further typed parameters in the effect editor.
            </p>
          </>
        )}
        <Field label="Instance nickname (optional)">
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={definition?.product ?? "My effect"}
            maxLength={160}
          />
        </Field>
        <label className="mm-check">
          <input
            type="checkbox"
            checked={map}
            disabled={!rack.macros.length}
            onChange={(e) => setMap(e.target.checked)}
          />{" "}
          Add and map a parameter
        </label>
        <div className="mm-row">
          <Action onClick={close}>Cancel</Action>
          <Action primary type="submit" disabled={processing}>
            Add effect
          </Action>
        </div>
      </form>
    </Modal>
  );
}
export function Chain({
  rack,
  edit,
  add,
  map,
  confirm,
  renderImage,
}: {
  rack: Rack;
  edit: EditRack;
  add: () => void;
  map: (id: string) => void;
  confirm: (title: string, message: string, action: () => void) => void;
  renderImage?: (device: Device) => React.ReactNode;
}) {
  const gesture = useReorderGesture((id, position) => {
    if (rack.deviceOrder.indexOf(id) === position) return;
    void edit((r) => {
      r.deviceOrder.splice(r.deviceOrder.indexOf(id), 1);
      r.deviceOrder.splice(position, 0, id);
    });
  });
  return (
    <section data-mm-reorder="devices">
      <div className="mm-section-head">
        <div>
          <h2>Effect chain</h2>
          <p className="mm-help">
            Single serial chain · {rack.devices.length} effects
          </p>
        </div>
        <Action primary onClick={add}>
          + Add effect
        </Action>
      </div>
      {!rack.devices.length && (
        <div className="mm-empty mm-empty-small">
          <h3>Shape the path through your rack.</h3>
          <p>Add a catalog effect or a custom device reference.</p>
          <Action onClick={add}>Choose an effect</Action>
        </div>
      )}
      {rack.deviceOrder.map((id, index) => {
        const d = rack.devices.find((d) => d.id === id)!,
          mappings = rack.mappings.filter((m) => m.target.deviceId === id);
        return (
          <article
            key={id}
            className={`mm-panel mm-device ${gesture.over === index ? "mm-drop" : ""}`}
            data-testid="device-card"
            data-mm-position={index}
          >
            <div className="mm-section-head">
              <Action
                {...gesture.bind(id)}
                aria-label={`Drag ${d.nickname} to reorder`}
                title="Drag to reorder; Move up/down is also available"
              >
                ⠿
              </Action>
              <div>
                <p className="mm-eyebrow">
                  {String(index + 1).padStart(2, "0")} / {d.definition.vendor} ·{" "}
                  {d.definition.custom ? "Custom" : "Partial catalog"}
                </p>
                <h3>{d.nickname}</h3>
              </div>
              <label className="mm-check">
                <input
                  type="checkbox"
                  checked={d.enabled}
                  onChange={(e) =>
                    void edit((r) => {
                      r.devices.find((x) => x.id === id)!.enabled =
                        e.target.checked;
                    })
                  }
                />{" "}
                Planned enabled
              </label>
            </div>
            <div className="mm-device-body">
              {renderImage?.(d)}
              <div>
                <p className="mm-help">
                  {d.definition.product} · revision {d.definition.revision}
                  <br />
                  {d.definition.versionScope}
                </p>
                <details>
                  <summary>Instance & configuration</summary>
                  <DeviceDetails
                    key={`${d.id}-${rack.updatedAt}`}
                    device={d}
                    edit={edit}
                  />
                </details>
                <p className="mm-help">{mappings.length} parameters mapped</p>
                {mappings.map((m) => (
                  <p className="mm-device-mapping" key={m.id}>
                    {
                      d.definition.parameters.find(
                        (p) => p.id === m.target.parameterId,
                      )?.name
                    }
                    <span>
                      → M{rack.slots.indexOf(m.macroId) + 1}{" "}
                      {rack.macros.find((x) => x.id === m.macroId)?.name}
                    </span>
                  </p>
                ))}
              </div>
            </div>
            <div className="mm-row mm-wrap">
              <Action primary onClick={() => map(id)}>
                Map parameter
              </Action>
              <Action
                disabled={index === 0}
                onClick={() => void edit((r) => reorderDevice(r, id, -1))}
              >
                ↑ Up
              </Action>
              <Action
                disabled={index === rack.devices.length - 1}
                onClick={() => void edit((r) => reorderDevice(r, id, 1))}
              >
                ↓ Down
              </Action>
              <Action
                onClick={() =>
                  void edit((r) => {
                    duplicateDevice(r, id);
                  })
                }
              >
                Duplicate
              </Action>
              <Action
                onClick={() =>
                  confirm(
                    "Duplicate with assignments?",
                    `Copy ${mappings.length} assignments onto an independent ${d.nickname} instance.`,
                    () =>
                      void edit((r) => {
                        duplicateDevice(r, id, true);
                      }),
                  )
                }
              >
                Copy with mappings
              </Action>
              <Action
                onClick={() =>
                  confirm(
                    "Delete effect?",
                    `Remove ${d.nickname}, ${mappings.length} mappings, and ${rack.pins.filter((p) => p.target.deviceId === id).length} pins. Undo restores their screenshot references.`,
                    () => void edit((r) => deleteDevice(r, id)),
                  )
                }
              >
                Delete
              </Action>
            </div>
          </article>
        );
      })}
    </section>
  );
}
