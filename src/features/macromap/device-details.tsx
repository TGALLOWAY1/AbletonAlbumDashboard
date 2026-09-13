"use client";
import { useState } from "react";
import { type Device, type Parameter } from "./model";
import { type EditRack } from "./macros";
import { Action, Field } from "./ui";
import { useDraft } from "./drafts";
import { customDefinition } from "./catalog";
import { useToast } from "@/components/toast";
export function DeviceDetails({
  device,
  edit,
}: {
  device: Device;
  edit: EditRack;
}) {
  const [draft, setDraft, clear] = useDraft(`device:${device.id}`, {
    nickname: device.nickname,
    notes: device.notes,
  });
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void edit((r) =>
            Object.assign(r.devices.find((d) => d.id === device.id)!, draft),
          ).then((ok) => {
            if (ok) clear();
          });
        }}
      >
        <Field label="Instance nickname">
          <input
            required
            maxLength={160}
            value={draft.nickname}
            onChange={(e) => setDraft({ ...draft, nickname: e.target.value })}
          />
        </Field>
        <Field label="Device notes">
          <textarea
            value={draft.notes}
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          />
        </Field>
        <Action type="submit">Save instance details</Action>
      </form>
      {device.definition.configurations.map((c) => (
        <Field key={c.key} label={c.label}>
          <select
            value={device.config[c.key] ?? ""}
            onChange={(e) =>
              void edit((r) => {
                const d = r.devices.find((x) => x.id === device.id)!;
                if (e.target.value) d.config[c.key] = e.target.value;
                else delete d.config[c.key];
              })
            }
          >
            <option value="">Unknown / choose planning mode</option>
            {c.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Field>
      ))}
      {device.definition.custom && (
        <CustomParameter device={device} edit={edit} />
      )}
    </>
  );
}
function CustomParameter({ device, edit }: { device: Device; edit: EditRack }) {
  const [type, setType] = useState<Parameter["type"]>("continuous");
  const { toast } = useToast();
  return (
    <details>
      <summary>Add custom parameter</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            data = new FormData(form);
          const name = String(data.get("name")),
            unit = String(data.get("unit") ?? "").trim() || null,
            options = String(data.get("options") ?? "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
          if (type === "enum" && options.length < 2) {
            toast("Enter at least two comma-separated options");
            return;
          }
          const p = customDefinition(
            device.definition.product,
            name,
            type,
            unit,
            options,
          ).parameters[0];
          if (type === "stepped") p.step = Number(data.get("step"));
          void edit((r) => {
            const d = r.devices.find((x) => x.id === device.id)!;
            d.definition.parameters.push(p);
            d.definition.revision = String(Number(d.definition.revision) + 1);
          }).then((ok) => {
            if (ok) form.reset();
          });
        }}
      >
        <Field label="Custom parameter name">
          <input required name="name" maxLength={160} />
        </Field>
        <Field label="Parameter type">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as Parameter["type"])}
          >
            <option value="continuous">Continuous numeric</option>
            <option value="stepped">Stepped numeric</option>
            <option value="boolean">Boolean switch</option>
            <option value="enum">Options / enum</option>
          </select>
        </Field>
        {["continuous", "stepped"].includes(type) && (
          <Field label="Unit (user-entered, optional)">
            <input name="unit" maxLength={40} />
          </Field>
        )}
        {type === "stepped" && (
          <Field label="Step size (user-entered)">
            <input
              type="number"
              min="0.000001"
              step="any"
              required
              name="step"
            />
          </Field>
        )}
        {type === "enum" && (
          <Field label="Options, separated by commas">
            <input name="options" required />
          </Field>
        )}
        <Action type="submit">Add custom parameter</Action>
      </form>
    </details>
  );
}
