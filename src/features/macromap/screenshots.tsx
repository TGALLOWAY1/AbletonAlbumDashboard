"use client";
import { useEffect, useState, useRef } from "react";
import { type Asset, type Device, type Rack, macroLabel } from "./model";
import { prepareImage, attachImage, placePin, normalizedPoint } from "./images";
import { Action, Field, Modal } from "./ui";
import { useToast } from "@/components/toast";
import { type EditRack } from "./macros";
export function LocalImage({
  load,
  id,
  alt,
  thumbnail = false,
}: {
  load: (id: string) => Promise<Asset | undefined>;
  id: string;
  alt: string;
  thumbnail?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(
    null,
  );
  useEffect(() => {
    let canceled = false,
      objectUrl: string | null = null;
    load(id)
      .then((asset) => {
        if (asset && !canceled) {
          objectUrl = URL.createObjectURL(
            thumbnail ? asset.thumbnail : asset.blob,
          );
          setLoaded({ id, url: objectUrl });
        }
      })
      .catch(() => {
        if (!canceled) setLoaded(null);
      });
    return () => {
      canceled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, load, thumbnail]);
  // Local Blob images never pass through the server's Next image optimizer.
  return loaded?.id === id ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={loaded.url} alt={alt} loading="lazy" draggable={false} />
  ) : (
    <span className="mm-help">Screenshot missing or loading…</span>
  );
}
export function ImagePicker({
  accept,
  children,
}: {
  accept: (file: File) => void;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="mm-image-picker"
      tabIndex={0}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) accept(f);
      }}
      onPaste={(e) => {
        const f = Array.from(e.clipboardData.items)
          .find((i) => i.kind === "file")
          ?.getAsFile();
        if (f) {
          e.preventDefault();
          accept(f);
        }
      }}
    >
      {children}
      <label className="mm-action">
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Choose screenshot"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) accept(file);
            e.target.value = "";
          }}
        />
        Choose screenshot
      </label>
      <p className="mm-help">
        PNG, JPEG, WebP · up to 10 MB / 25 MP
        <br />
        Drop a file here or focus here and paste an image.
      </p>
    </div>
  );
}
export function DeviceScreenshot({
  rack,
  device,
  load,
  save,
  edit,
  openMapping,
}: {
  rack: Rack;
  device: Device;
  load: (id: string) => Promise<Asset | undefined>;
  save: (edit: (r: Rack) => void, assets?: Asset[]) => Promise<boolean>;
  edit: EditRack;
  openMapping: (id: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [pending, setPending] = useState<Asset | null>(null),
    [busy, setBusy] = useState(false),
    [parameterId, setParameterId] = useState(
      device.definition.parameters[0]?.id ?? "",
    ),
    [x, setX] = useState(0.5),
    [y, setY] = useState(0.5);
  const { toast } = useToast();
  const meta = rack.assets.find((a) => a.id === device.imageId);
  const pins = rack.pins.filter((p) => p.target.deviceId === device.id);
  async function accept(file: File) {
    setBusy(true);
    try {
      const asset = await prepareImage(file);
      setPending(asset);
      setOpen(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Image could not be loaded");
    } finally {
      setBusy(false);
    }
  }
  function pin(px: number, py: number) {
    if (!parameterId) return;
    void edit((r) =>
      placePin(
        r,
        { deviceId: device.id, moduleInstancePath: [], parameterId },
        px,
        py,
      ),
    );
  }
  return (
    <div className="mm-screenshot-card">
      {device.imageId && meta && !meta.missing ? (
        <button
          className="mm-thumbnail"
          onClick={() => setOpen(true)}
          aria-label={`Open screenshot for ${device.nickname}`}
        >
          <LocalImage
            key={device.imageId}
            load={load}
            id={device.imageId}
            alt={`${device.nickname} reference screenshot`}
            thumbnail
          />
        </button>
      ) : (
        <div className="mm-screenshot-placeholder">
          <span>
            {meta?.missing
              ? "Screenshot missing from import"
              : "Screenshot reference"}
          </span>
          <small>Attach your device view</small>
        </div>
      )}
      <ImagePicker accept={(file) => void accept(file)} />
      {busy && <p role="status">Processing locally…</p>}
      {device.imageId && (
        <Action onClick={() => setOpen(true)}>Pins · {pins.length}</Action>
      )}
      {open && (
        <Modal
          title={`${device.nickname} · screenshot pins`}
          description="Pins refer to parameters; their macro labels follow current assignments. Select a parameter, then tap its control in the image, or enter coordinates."
          close={() => {
            setOpen(false);
            setPending(null);
          }}
        >
          {pending ? (
            <>
              <p className="mm-warning">
                {device.imageId
                  ? `Replacing this image marks ${pins.length} pins for review. Reposition each pin on the new image.`
                  : "Confirm this local screenshot reference."}
              </p>
              <PendingImage asset={pending} />
              <div className="mm-row">
                <Action onClick={() => setPending(null)}>Cancel image</Action>
                <Action
                  primary
                  onClick={() =>
                    void save(
                      (r) => attachImage(r, device.id, pending),
                      [pending],
                    ).then((ok) => {
                      if (ok) setPending(null);
                    })
                  }
                >
                  Use screenshot
                </Action>
              </div>
            </>
          ) : device.imageId && meta && !meta.missing ? (
            <>
              <Field label="Pin parameter">
                <select
                  value={parameterId}
                  onChange={(e) => setParameterId(e.target.value)}
                >
                  {device.definition.parameters.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.group} / {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div
                className="mm-pin-image"
                style={{ aspectRatio: `${meta.width}/${meta.height}` }}
                onClick={(e) => {
                  const point = normalizedPoint(
                    e.clientX,
                    e.clientY,
                    e.currentTarget.getBoundingClientRect(),
                  );
                  setX(point.x);
                  setY(point.y);
                  pin(point.x, point.y);
                }}
              >
                <LocalImage
                  key={device.imageId}
                  load={load}
                  id={device.imageId}
                  alt={`${device.nickname} full screenshot`}
                />
                {pins.map((p, i) => {
                  const mapping = rack.mappings.find(
                    (m) =>
                      m.target.deviceId === device.id &&
                      m.target.parameterId === p.target.parameterId,
                  );
                  return (
                    <button
                      key={p.id}
                      className={`mm-pin ${p.needsReview ? "mm-pin-review" : ""}`}
                      style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                      aria-label={`Pin ${i + 1}: ${device.definition.parameters.find((x) => x.id === p.target.parameterId)?.name}${p.needsReview ? ", needs review" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (mapping) {
                          setOpen(false);
                          openMapping(mapping.id);
                        } else {
                          setParameterId(p.target.parameterId);
                          setX(p.x);
                          setY(p.y);
                        }
                      }}
                    >
                      {mapping
                        ? `M${rack.slots.indexOf(mapping.macroId) + 1}`
                        : i + 1}
                    </button>
                  );
                })}
              </div>
              <div className="mm-row">
                <Field label="Pin X (%)">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={Number((x * 100).toFixed(2))}
                    onChange={(e) => setX(Number(e.target.value) / 100)}
                  />
                </Field>
                <Field label="Pin Y (%)">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={Number((y * 100).toFixed(2))}
                    onChange={(e) => setY(Number(e.target.value) / 100)}
                  />
                </Field>
                <Action onClick={() => pin(x, y)}>Save pin</Action>
              </div>
              <ol className="mm-pin-legend">
                {pins.map((p, i) => {
                  const mapping = rack.mappings.find(
                    (m) =>
                      m.target.deviceId === device.id &&
                      m.target.parameterId === p.target.parameterId,
                  );
                  return (
                    <li key={p.id}>
                      <div>
                        <strong>
                          {i + 1}.{" "}
                          {
                            device.definition.parameters.find(
                              (x) => x.id === p.target.parameterId,
                            )?.name
                          }
                        </strong>
                        <p>
                          {mapping
                            ? macroLabel(rack, mapping.macroId)
                            : "Not assigned"}{" "}
                          {p.needsReview ? "· Needs image review" : ""}
                        </p>
                      </div>
                      <Action
                        onClick={() => {
                          setParameterId(p.target.parameterId);
                          setX(p.x);
                          setY(p.y);
                        }}
                      >
                        Move / review
                      </Action>
                      <Action
                        aria-label={`Remove pin ${i + 1}`}
                        onClick={() =>
                          void edit((r) => {
                            r.pins = r.pins.filter((x) => x.id !== p.id);
                          })
                        }
                      >
                        Remove
                      </Action>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p className="mm-help">Attach a screenshot to place pins.</p>
          )}
        </Modal>
      )}
    </div>
  );
}
export function PendingImage({ asset }: { asset: Asset }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(asset.blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [asset]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      alt="Selected screenshot preview"
      className="mm-pending-image"
    />
  );
}
