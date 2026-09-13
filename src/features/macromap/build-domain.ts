import { type Rack, type Device, macroLabel, parameterFor } from "./model";
import { endpointText, mappingWarnings } from "./mapping-domain";
function configurationText(d: Device) {
  return (
    Object.entries(d.config)
      .map(
        ([key, value]) =>
          `${d.definition.configurations.find((c) => c.key === key)?.label ?? key}: ${value}`,
      )
      .join("; ") || "Not specified"
  );
}
export function buildSteps(r: Rack) {
  const chain = {
    key: "chain",
    label: "Assemble serial effect chain",
    detail: r.deviceOrder
      .map((id, i) => {
        const d = r.devices.find((d) => d.id === id)!;
        return `${i + 1}. ${d.nickname} — ${d.definition.vendor} ${d.definition.product} / ${d.definition.revision}; planned ${d.enabled ? "enabled" : "bypassed"}; configuration: ${configurationText(d)}${d.notes ? `; ${d.notes}` : ""}`;
      })
      .join("\n"),
    warnings: [] as string[],
  };
  return [
    chain,
    ...r.mappings.map((m) => {
      const { device: d, parameter: p } = parameterFor(r, m.target);
      return {
        key: `mapping:${m.id}`,
        label: macroLabel(r, m.macroId),
        detail: `${d.nickname} / ${p.group} / ${p.name}\nAt macro minimum: ${endpointText(p, m.minimum)}\nAt macro maximum: ${endpointText(p, m.maximum)}\nDefinition: ${d.definition.vendor} ${d.definition.product} ${d.definition.revision}; ${d.definition.versionScope}\nConfiguration: ${configurationText(d)}\n${m.notes}`,
        warnings: mappingWarnings(r, m),
      };
    }),
  ].map((step) => ({
    ...step,
    fingerprint: JSON.stringify([
      step.label,
      step.detail,
      step.warnings,
      step.key === "chain"
        ? r.deviceOrder
        : r.mappings
            .filter((m) => `mapping:${m.id}` === step.key)
            .map((m) => ({
              target: m.target,
              minimum: m.minimum,
              maximum: m.maximum,
              definition: parameterFor(r, m.target).parameter,
            })),
    ]),
  }));
}
export function buildMarkdown(r: Rack) {
  const lines = [
    `# ${r.name}`,
    "",
    "MacroMap build sheet · recreate manually in Ableton Live.",
    "Single serial effect chain. Visual preview only. Host exposure and native curves require verification.",
    "",
    r.notes,
    "",
    "## Macro layout (8 × 2)",
    "",
    `| ${r.slots
      .slice(0, 8)
      .map(
        (id, i) =>
          `${i + 1}: ${r.macros.find((m) => m.id === id)?.name.replaceAll("|", "/") ?? "Empty"}`,
      )
      .join(" | ")} |`,
    "|---|---|---|---|---|---|---|---|",
    `| ${r.slots
      .slice(8, 16)
      .map(
        (id, i) =>
          `${i + 9}: ${r.macros.find((m) => m.id === id)?.name.replaceAll("|", "/") ?? "Empty"}`,
      )
      .join(" | ")} |`,
    "",
    "## Build instructions",
    "",
  ];
  for (const step of buildSteps(r))
    lines.push(
      `### ${step.label}`,
      step.detail,
      ...step.warnings.map((w) => `- Needs verification: ${w}`),
      "",
    );
  lines.push("## Macro details", "");
  for (const id of r.slots) {
    const m = r.macros.find((m) => m.id === id);
    if (m)
      lines.push(
        `- ${macroLabel(r, m.id)}; default ${(m.defaultValue * 100).toFixed(2)}%; preview ${(m.value * 100).toFixed(2)}%; ${m.lowLabel} → ${m.highLabel}; ${m.intent}; ${m.notes}`,
      );
  }
  lines.push("", "## Variations", "");
  for (const v of r.variations)
    lines.push(
      `### ${v.name}`,
      ...r.slots
        .filter(Boolean)
        .map(
          (id) =>
            `- ${macroLabel(r, id!)}: ${v.values[id!] === undefined ? "Not included" : `${(v.values[id!] * 100).toFixed(2)}%`}`,
        ),
      "",
    );
  return lines.join("\n");
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const escapeXML = (value: string) =>
  value.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function macroLayoutSVG(r: Rack) {
  const cells = r.slots
    .map((id, i) => {
      const m = r.macros.find((m) => m.id === id),
        x = 24 + (i % 8) * 152,
        y = 86 + Math.floor(i / 8) * 174,
        value = m?.value ?? 0,
        angle = ((-135 + value * 270) * Math.PI) / 180;
      return `<g transform="translate(${x},${y})"><title>Slot ${i + 1}: ${escapeXML(m?.name ?? "Empty")}</title><rect width="144" height="162" rx="5" fill="#f3f2ed" stroke="#b8bbb3"/><text x="10" y="20" font-size="12" fill="#62655f">${i + 1}</text><text x="72" y="42" font-size="12" text-anchor="middle">${escapeXML((m?.shortLabel || m?.name || "Empty").slice(0, 18))}</text><circle cx="72" cy="88" r="28" fill="none" stroke="#b8bbb3" stroke-width="4" stroke-dasharray="132 176" transform="rotate(135 72 88)"/><circle cx="72" cy="88" r="28" fill="none" stroke="#ae662e" stroke-width="4" stroke-dasharray="${132 * value} 176" transform="rotate(135 72 88)"/><line x1="72" y1="88" x2="${72 + Math.sin(angle) * 24}" y2="${88 - Math.cos(angle) * 24}" stroke="#232522" stroke-width="4" stroke-linecap="round"/><text x="72" y="140" text-anchor="middle" font-size="14">${m ? `${(value * 100).toFixed(1)}%` : "—"}</text></g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1256" height="472" viewBox="0 0 1256 472"><rect width="1256" height="472" fill="#e6e5e0"/><g fill="#232522" font-family="Arial,sans-serif"><text x="24" y="35" font-size="24" font-weight="bold">${escapeXML(r.name.slice(0, 80))}</text><text x="24" y="60" font-size="12">MacroMap · 16-macro layout · visual design preview</text>${cells}<text x="24" y="455" font-size="11">1–8 above 9–16 · Build manually in Ableton Live</text></g></svg>`;
}
