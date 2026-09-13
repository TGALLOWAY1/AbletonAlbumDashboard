"use client";
import { useState } from "react";
import { type Rack, type Asset } from "./model";
import {
  backupZIP,
  designJSON,
  stageImport,
  type StagedImport,
} from "./transfers";
import { download } from "./build-domain";
import { Action, Modal } from "./ui";
import { useToast } from "@/components/toast";
export function TransferControls({
  racks,
  load,
  restore,
}: {
  racks: Rack[];
  load: (id: string) => Promise<Asset | undefined>;
  restore: (staged: StagedImport) => Promise<boolean>;
}) {
  const [staged, setStaged] = useState<StagedImport | null>(null),
    [busy, setBusy] = useState(false);
  const { toast } = useToast();
  async function backup() {
    setBusy(true);
    try {
      download(
        await backupZIP(racks, load),
        `${racks.length === 1 ? racks[0].name : "MacroMap-library"}.macromap.zip`,
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Backup failed");
    } finally {
      setBusy(false);
    }
  }
  async function read(file: File) {
    setBusy(true);
    try {
      setStaged(await stageImport(file));
    } catch (e) {
      toast(
        `Import rejected. Existing library preserved. ${e instanceof Error ? e.message : "Invalid backup"}`,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mm-transfers">
      <div className="mm-row mm-wrap">
        <Action disabled={busy || !racks.length} onClick={() => void backup()}>
          Full backup (.zip)
        </Action>
        <Action
          disabled={busy || !racks.length}
          onClick={() =>
            download(
              new Blob([designJSON(racks)], { type: "application/json" }),
              "MacroMap-design-excludes-images.json",
            )
          }
        >
          Design JSON · excludes images
        </Action>
        <label className="mm-action">
          <input
            aria-label="Import MacroMap backup or JSON"
            type="file"
            disabled={busy}
            accept=".json,.zip,.macromap.zip"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void read(file);
              e.target.value = "";
            }}
          />
          Import backup / JSON
        </label>
      </div>
      {busy && (
        <p role="status" className="mm-help">
          Processing backup locally…
        </p>
      )}
      {staged && (
        <Modal
          title="Review import"
          description="Validated before writing. Import creates new rack and entity identities; existing designs are preserved."
          close={() => setStaged(null)}
        >
          <p>
            Schema {staged.library.schemaVersion} ·{" "}
            {staged.library.racks.length} racks · {staged.assets.length}{" "}
            screenshot assets
          </p>
          {staged.library.racks.map((r) => (
            <div key={r.id}>
              <h3>{r.name}</h3>
              <p className="mm-help">
                {r.macros.length} macros · {r.devices.length} effects ·{" "}
                {r.mappings.length} mappings · {r.variations.length} variations
                · {r.pins.length} pins
              </p>
            </div>
          ))}
          {staged.warnings.length > 0 && (
            <div className="mm-warning">
              {staged.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}
          <div className="mm-row">
            <Action onClick={() => setStaged(null)}>Cancel</Action>
            <Action
              primary
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void restore(staged)
                  .then((ok) => {
                    if (ok) setStaged(null);
                  })
                  .finally(() => setBusy(false));
              }}
            >
              Import as new copies
            </Action>
          </div>
        </Modal>
      )}
    </div>
  );
}
