import {
  PAD_CATEGORIES,
  UNASSIGNED_COLOR,
  padTextColor,
  pushView,
  quadrantLabel,
  rackView,
  type PadCell,
  type PadLayoutDoc,
} from "@/lib/pad-layout/layout";

/**
 * The layout as one picture: the Push grid on the left, and beside it the
 * whole Drum Rack as a loading reference. Drawn straight onto a canvas from
 * the same two view models the page renders, so the image cannot disagree
 * with the screen — and with no DOM-to-image library to carry.
 */

const BG = "#131313";
const PANEL = "#1c1b1b";
const TEXT = "#e9e6e4";
const MUTED = "#a3a3ad";
const ACCENT = "#ffb95f";
const FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + "…").width > width) cut = cut.slice(0, -1);
  return cut + "…";
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCell(
  ctx: CanvasRenderingContext2D,
  cell: PadCell,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { nameSize: number; noteSize: number; dim?: boolean },
) {
  ctx.globalAlpha = opts.dim ? 0.5 : 1;
  roundRect(ctx, x, y, w, h, Math.min(10, h / 5));
  ctx.fillStyle = cell.color;
  ctx.fill();
  if (!cell.assignment) {
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  const color = cell.assignment ? padTextColor(cell.color) : "rgba(255,255,255,0.5)";
  const pad = Math.max(5, w * 0.07);
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  if (cell.assignment?.name) {
    ctx.font = `600 ${opts.nameSize}px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(fit(ctx, cell.assignment.name, w - pad * 2), x + pad, y + pad);
  }
  ctx.font = `${opts.noteSize}px ${MONO}`;
  ctx.textBaseline = "bottom";
  ctx.globalAlpha = (opts.dim ? 0.5 : 1) * (cell.assignment ? 0.8 : 1);
  ctx.textAlign = "left";
  ctx.fillText(cell.noteName, x + pad, y + h - pad + 1);
  ctx.textAlign = "right";
  ctx.fillText(String(cell.note), x + w - pad, y + h - pad + 1);
  ctx.globalAlpha = 1;
}

export function renderLayoutImage(name: string, doc: PadLayoutDoc): HTMLCanvasElement {
  const grid = pushView(doc);
  const blocks = rackView(doc);

  const M = 48;
  const HEADER = 96;
  const PAD = 84;
  const GAP = 8;
  const QGAP = 22;
  const pushSize = PAD * 8 + GAP * 6 + QGAP;

  // The rack as columns of two pages, so the middle of it has the same shape
  // as the Push grid beside it.
  const CW = 104;
  const CH = 74;
  const CGAP = 5;
  const blockW = CW * 4 + CGAP * 3;
  const blockH = CH * 4 + CGAP * 3;
  const LABEL = 22;
  const BGAP = 18;
  const columns: (typeof blocks)[] = [];
  const lead = blocks.length % 2; // a short first page stands alone
  if (lead) columns.push([blocks[0]]);
  for (let i = lead; i < blocks.length; i += 2) columns.push(blocks.slice(i, i + 2));
  const rackW = columns.length * blockW + (columns.length - 1) * BGAP;
  const rackH = 2 * (blockH + LABEL) + BGAP;

  const bodyH = Math.max(pushSize, rackH);
  const LEGEND = 64;
  const width = M + pushSize + M + rackW + M;
  const height = HEADER + 36 + bodyH + LEGEND + M;

  const canvas = document.createElement("canvas");
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = TEXT;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText(fit(ctx, name, width - M * 2), M, 62);
  ctx.fillStyle = MUTED;
  ctx.font = `15px ${FONT}`;
  const first = grid[7][0];
  ctx.fillText(
    `Push 64 Pads · bottom-left pad ${first ? `${first.noteName} (MIDI ${first.note})` : ""} · ${Object.keys(doc.pads).length} cells assigned`,
    M,
    88,
  );

  const top = HEADER + 36;
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText("PUSH LAYOUT", M, top - 12);
  ctx.fillText("DRUM RACK PLACEMENT", M + pushSize + M, top - 12);

  // Push grid
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const x = M + col * (PAD + GAP) + (col >= 4 ? QGAP - GAP : 0);
      const y = top + row * (PAD + GAP) + (row >= 4 ? QGAP - GAP : 0);
      const pad = grid[row][col];
      if (!pad) {
        roundRect(ctx, x, y, PAD, PAD, 10);
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      drawCell(ctx, pad, x, y, PAD, PAD, { nameSize: 14, noteSize: 11 });
    }
  }

  // Drum Rack
  const rackX = M + pushSize + M;
  columns.forEach((column, ci) => {
    const x = rackX + ci * (blockW + BGAP);
    column.forEach((block, bi) => {
      // Lower page at the bottom of the column, like the Push quadrants.
      const slot = column.length === 2 ? 1 - bi : 1;
      const y = top + slot * (blockH + LABEL + BGAP);
      const lowCell = block.rows[block.rows.length - 1][0];
      const highRow = block.rows[0];
      roundRect(ctx, x - 6, y - 4, blockW + 12, blockH + LABEL + 10, 10);
      ctx.fillStyle = PANEL;
      ctx.fill();
      if (block.onPush) {
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.font = `12px ${MONO}`;
      ctx.fillStyle = TEXT;
      ctx.fillText(
        `${lowCell.noteName} – ${highRow[highRow.length - 1].noteName}  ·  ${block.low}–${block.high}`,
        x,
        y + 13,
      );
      if (block.onPush && lowCell.pad) {
        ctx.textAlign = "right";
        ctx.font = `600 12px ${FONT}`;
        ctx.fillStyle = ACCENT;
        ctx.fillText(`Push ${quadrantLabel(lowCell.pad)}`, x + blockW, y + 13);
      }
      // A short page keeps its rows at the bottom of the block.
      const rowOffset = 4 - block.rows.length;
      block.rows.forEach((row, ri) => {
        row.forEach((cell, c) => {
          drawCell(
            ctx,
            cell,
            x + c * (CW + CGAP),
            y + LABEL + (ri + rowOffset) * (CH + CGAP),
            CW,
            CH,
            { nameSize: 13, noteSize: 11, dim: !cell.pad },
          );
        });
      });
    });
  });

  // Legend
  let lx = M;
  const ly = top + bodyH + 34;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `14px ${FONT}`;
  for (const c of [...PAD_CATEGORIES, { label: "Unassigned", color: UNASSIGNED_COLOR }]) {
    roundRect(ctx, lx, ly - 8, 16, 16, 4);
    ctx.fillStyle = c.color;
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.fillText(c.label, lx + 24, ly + 1);
    lx += 24 + ctx.measureText(c.label).width + 28;
  }

  return canvas;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text: string, filename: string, type: string) {
  downloadBlob(new Blob([text], { type }), filename);
}
