import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import { exampleRack } from "../../src/features/macromap/commands";
import { CATALOG } from "../../src/features/macromap/catalog";
import {
  addDevice,
  createMapping,
} from "../../src/features/macromap/mapping-domain";
import {
  emptyLibrary,
  uid,
  validateLibrary,
} from "../../src/features/macromap/model";

test("16 macros, 20 screenshot devices, 150 mappings stay responsive", async ({
  page,
  browser,
}) => {
  await page.goto("/macromap");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = 80;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#333";
    ctx.fillRect(0, 0, 160, 80);
    ctx.fillStyle = "#ddd";
    ctx.font = "12px sans-serif";
    ctx.fillText("Synthetic QA reference", 10, 40);
    return Array.from(atob(c.toDataURL("image/png").split(",")[1]), (x) =>
      x.charCodeAt(0),
    );
  });
  const rack = exampleRack();
  rack.name = "Stress fixture · 150 mappings";
  const definition = CATALOG.find((d) => d.id === "ableton.eq-eight")!;
  for (let i = 0; i < 20; i++) {
    const d = addDevice(rack, definition, `QA EQ ${i + 1}`);
    d.imageId = uid();
    rack.assets.push({
      id: d.imageId,
      mime: "image/png",
      width: 160,
      height: 80,
      bytes: png.length,
      revision: 1,
      missing: false,
    });
    for (const p of definition.parameters.slice(0, 8)) {
      if (rack.mappings.length === 150) break;
      createMapping(rack, rack.macros[rack.mappings.length % 16].id, {
        deviceId: d.id,
        moduleInstancePath: [],
        parameterId: p.id,
      });
    }
  }
  const library = validateLibrary({
    ...emptyLibrary(),
    revision: 1,
    racks: [rack],
  });
  await page.evaluate(
    ({ library, png }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("finish-five-macromap");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(["library", "assets"], "readwrite");
          tx.objectStore("library").put(library, "current");
          for (const meta of library.racks[0].assets) {
            const blob = new Blob([new Uint8Array(png)], { type: "image/png" });
            tx.objectStore("assets").put({ ...meta, blob, thumbnail: blob });
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { library, png },
  );
  await page.reload();
  await page
    .getByRole("button", { name: /Stress fixture · 150 mappings/ })
    .click();
  const times: Record<string, number> = {};
  const nav = (name: string) =>
    page
      .getByRole("navigation", { name: "MacroMap", exact: true })
      .getByRole("button", { name, exact: true });
  let start = performance.now();
  await nav("Chain").click();
  await expect(page.getByTestId("device-card")).toHaveCount(20);
  times.chainMs = performance.now() - start;
  await expect(page.locator('img[loading="lazy"]')).toHaveCount(20);
  const first = page.locator('img[loading="lazy"]').first();
  await expect
    .poll(() =>
      first.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);
  start = performance.now();
  await nav("Mappings").click();
  await expect(page.locator(".mm-mapping-row")).toHaveCount(150);
  times.mappingsMs = performance.now() - start;
  await page.setViewportSize({ width: 390, height: 844 });
  await nav("Macros").click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    Object.assign(window, { qaImageURLs: 0 });
    URL.createObjectURL = function (blob) {
      (window as unknown as { qaImageURLs: number }).qaImageURLs++;
      return original.call(URL, blob);
    };
  });
  start = performance.now();
  for (let i = 0; i < 10; i++)
    await page
      .getByRole("slider", { name: "Preview value", exact: true })
      .press("ArrowRight");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  times.tenPreviewEditsMs = performance.now() - start;
  expect(
    await page.evaluate(
      () => (window as unknown as { qaImageURLs: number }).qaImageURLs,
    ),
  ).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "docs/qa/macromap/stress-390.png",
    fullPage: true,
  });
  const report = {
    browser: browser.version(),
    platform: `${os.platform()} ${os.arch()}`,
    cpu: os.cpus()[0]?.model,
    cpus: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 1024 ** 3),
    runtime: process.version,
    viewport: { width: 390, height: 844 },
    fixture: {
      macros: 16,
      devices: 20,
      mappings: 150,
      images: 20,
      imageBytes: png.length * 20,
    },
    timings: times,
    limitations:
      "Single local Chrome run; elapsed automation time includes browser round trips. Not a physical iPhone benchmark.",
  };
  await writeFile(
    "docs/qa/macromap/performance.json",
    JSON.stringify(report, null, 2),
  );
});
