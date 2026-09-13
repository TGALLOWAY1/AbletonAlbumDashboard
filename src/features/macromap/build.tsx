"use client";
import { type Rack } from "./model";
import {
  buildMarkdown,
  buildSteps,
  download,
  macroLayoutSVG,
} from "./build-domain";
import { type EditRack } from "./macros";
import { useDraft } from "./drafts";
import { Action, Field } from "./ui";
export function Build({ rack, edit }: { rack: Rack; edit: EditRack }) {
  const steps = buildSteps(rack);
  const [notes, setNotes, clearNotes] = useDraft(`rack:${rack.id}`, rack.notes);
  const done = steps.filter(
    (s) => rack.checkpoints[s.key]?.fingerprint === s.fingerprint,
  ).length;
  return (
    <section className="mm-panel">
      <div className="mm-section-head">
        <div>
          <h2>Build in Ableton</h2>
          <p className="mm-help">
            {done} of {steps.length} instructions checked
          </p>
        </div>
      </div>
      <div className="mm-row mm-wrap">
        <Action
          primary
          onClick={() =>
            download(
              new Blob([buildMarkdown(rack)], { type: "text/markdown" }),
              `${rack.name}.md`,
            )
          }
        >
          Export Markdown
        </Action>
        <Action
          onClick={() =>
            download(
              new Blob([macroLayoutSVG(rack)], { type: "image/svg+xml" }),
              `${rack.name}-layout.svg`,
            )
          }
        >
          Export layout image
        </Action>
      </div>
      <p className="mm-help">
        A manual build checklist. Checks record your work; they do not certify
        host compatibility or native preview curves.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void edit((r) => {
            r.notes = notes;
          }).then((ok) => {
            if (ok) clearNotes();
          });
        }}
      >
        <Field label="Rack notes">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Action type="submit">Save rack notes</Action>
      </form>
      <div>
        {steps.map((step) => {
          const checkpoint = rack.checkpoints[step.key],
            checked = checkpoint?.fingerprint === step.fingerprint,
            stale = !!checkpoint && !checked,
            blocked = step.warnings.some(
              (w) =>
                w.startsWith("Inactive:") ||
                w.startsWith("Configuration unresolved:") ||
                w.startsWith("Configuration is mapped"),
            );
          return (
            <article className="mm-build-step" key={step.key}>
              <label className="mm-check">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={blocked}
                  onChange={(e) =>
                    void edit((r) => {
                      if (e.target.checked)
                        r.checkpoints[step.key] = {
                          fingerprint: step.fingerprint,
                          checkedAt: new Date().toISOString(),
                        };
                      else delete r.checkpoints[step.key];
                    })
                  }
                />
                <strong>{step.label}</strong>
                {stale && (
                  <span className="mm-review-text">Changed since checked</span>
                )}
              </label>
              <p className="mm-step-detail">{step.detail}</p>
              {step.warnings.map((w) => (
                <p className="mm-review-text" key={w}>
                  {w}
                </p>
              ))}
              {blocked && (
                <p className="mm-help">
                  Resolve the device planning mode before checking this step.
                </p>
              )}
            </article>
          );
        })}
      </div>
      <details>
        <summary>Full build sheet & variations</summary>
        <pre className="mm-build-text">{buildMarkdown(rack)}</pre>
      </details>
    </section>
  );
}
