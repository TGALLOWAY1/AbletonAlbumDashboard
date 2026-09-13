import { test, expect } from "@playwright/test";
test("create, swap and reload a real macro", async ({ page }) => {
  await page.goto("/macromap");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create your first rack" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Bass Movement");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("button", { name: "Slot 3: Empty", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill("Growl");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Move to slot…" }).click();
  await page
    .getByTestId("macro-grid")
    .last()
    .getByRole("button", { name: "Slot 6: Empty", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Slot 6: Growl", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Bass Movement/ }).click();
  await expect(
    page.getByRole("button", { name: "Slot 6: Growl", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByTestId("macro-grid").first().locator("button"),
  ).toHaveCount(16);
});
test("macro-first and device-first mappings build the same design", async ({
  page,
}) => {
  await page.goto("/macromap");
  await page.getByRole("button", { name: "Create your first rack" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Mapped rack");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("button", { name: "Slot 3: Empty", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill("Growl");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("button", { name: "+ Add mapping", exact: true })
    .click();
  await page.getByRole("button", { name: "+ Add effect", exact: true }).click();
  await page
    .getByLabel("Device definition")
    .selectOption("ableton.auto-filter");
  await page.getByRole("button", { name: "Add effect", exact: true }).click();
  await page.getByRole("button", { name: /^Freq continuous/ }).click();
  await page.getByRole("button", { name: "Save mapping", exact: true }).click();
  await page
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Chain", exact: true })
    .click();
  await page.getByRole("button", { name: "+ Add effect", exact: true }).click();
  await page.getByLabel("Device definition").selectOption("ableton.saturator");
  await page.getByRole("button", { name: "Add effect", exact: true }).click();
  await page.getByRole("button", { name: /^Drive continuous/ }).click();
  await page.getByRole("button", { name: "Save mapping", exact: true }).click();
  await page
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Build", exact: true })
    .click();
  await expect(page.locator(".mm-build-text")).toContainText(
    "Auto Filter / Filter / Freq",
  );
  await expect(page.locator(".mm-build-text")).toContainText(
    "Saturator / Input / Drive",
  );
  await expect(page.locator(".mm-build-text")).toContainText(
    "Host mappability unverified",
  );
});

async function readState(page: import("@playwright/test").Page) {
  return page.evaluate(
    async () =>
      await new Promise<import("../../src/features/macromap/model").Library>(
        (resolve, reject) => {
          const open = indexedDB.open("finish-five-macromap", 1);
          open.onsuccess = () => {
            const db = open.result,
              req = db
                .transaction("library")
                .objectStore("library")
                .get("current");
            req.onsuccess = () => {
              resolve(req.result);
              db.close();
            };
            req.onerror = () => reject(req.error);
          };
        },
      ),
  );
}

test("screenshot pins, variations, complete fresh-profile restoration and responsive layouts", async ({
  page,
  browser,
}) => {
  await page.goto("/macromap");
  await page.getByRole("button", { name: "Create your first rack" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Bass Movement");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("button", { name: "Slot 3: Empty", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill("Growl");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  for (const [name, color] of [
    ["Pre", "#535a57"],
    ["Post", "#66605c"],
  ]) {
    await page
      .getByRole("navigation", { name: "MacroMap", exact: true })
      .getByRole("button", { name: "Chain", exact: true })
      .click();
    await page
      .getByRole("button", { name: "+ Add effect", exact: true })
      .click();
    const data = await page.evaluate((color) => {
      const c = document.createElement("canvas");
      c.width = 800;
      c.height = 320;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 800, 320);
      ctx.fillStyle = "#deded7";
      ctx.font = "30px sans-serif";
      ctx.fillText("SYNTHETIC TEST REFERENCE", 30, 50);
      ctx.strokeStyle = "#c67d3e";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(400, 180, 65, 0, Math.PI * 1.8);
      ctx.stroke();
      return c.toDataURL("image/png").split(",")[1];
    }, color);
    await page
      .getByRole("dialog")
      .getByLabel("Choose screenshot", { exact: true })
      .setInputFiles({
        name: "reference.png",
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
      });
    await expect(
      page.getByAltText("Selected screenshot preview"),
    ).toBeVisible();
    await page.getByLabel("Instance nickname (optional)").fill(name);
    await page.getByRole("button", { name: "Add effect", exact: true }).click();
    await page.getByRole("button", { name: /^Gain continuous/ }).click();
    await page
      .getByRole("button", { name: "Save mapping", exact: true })
      .click();
    const card = page
      .getByTestId("device-card")
      .filter({ has: page.getByRole("heading", { name, exact: true }) });
    await card.getByRole("button", { name: "Pins · 0", exact: true }).click();
    await page.getByLabel("Pin X (%)").fill("50");
    await page.getByLabel("Pin Y (%)").fill("56");
    await page.getByRole("button", { name: "Save pin", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Pin 1: Gain", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }
  await page
    .getByTestId("device-card")
    .last()
    .getByRole("button", { name: "↑ Up", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Macros", exact: true })
    .click();
  await page
    .getByRole("button", { name: "+ Save current", exact: true })
    .click();
  await page.getByLabel("Variation name").fill("Default");
  await page
    .getByRole("button", { name: "Save variation", exact: true })
    .click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByLabel("Percent", { exact: true }).fill("73.1");
  await page.getByLabel("Percent", { exact: true }).blur();
  await expect(
    page.getByRole("button", { name: "Default · Modified", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "+ Save current", exact: true })
    .click();
  await page.getByLabel("Variation name").fill("Drop");
  await page
    .getByRole("button", { name: "Save variation", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Move to slot…", exact: true })
    .click();
  await page
    .getByTestId("macro-grid")
    .last()
    .getByRole("button", { name: "Slot 6: Empty", exact: true })
    .click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  const original = (await readState(page)).racks[0];
  expect(original.pins).toHaveLength(2);
  expect(original.variations).toHaveLength(2);
  expect(original.slots[5]).toBe(original.macros[0].id);
  for (const width of [360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    for (const tab of ["Macros", "Chain", "Mappings", "Build"]) {
      await page
        .getByRole("navigation", { name: "MacroMap", exact: true })
        .getByRole("button", { name: tab, exact: true })
        .click();
      const boxes = await page
        .getByTestId("macro-grid")
        .first()
        .locator("button")
        .evaluateAll((nodes) =>
          nodes.map((n) => {
            const r = n.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width };
          }),
        );
      expect(boxes).toHaveLength(16);
      expect(boxes.slice(0, 8).every((b) => b.y === boxes[0].y)).toBe(true);
      expect(boxes.slice(8).every((b) => b.y === boxes[8].y)).toBe(true);
      expect(boxes[8].y).toBeGreaterThan(boxes[0].y);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `docs/qa/macromap/${tab.toLowerCase()}-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.getByText("Backup & import", { exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Full backup (.zip)", exact: true })
    .click();
  const backup = await downloadEvent;
  const path = await backup.path();
  expect(path).toBeTruthy();
  await backup.saveAs("docs/qa/macromap/test-rack.macromap.zip");
  const fresh = await browser.newContext();
  const restored = await fresh.newPage();
  await restored.goto(new URL("/macromap", page.url()).href);
  await restored
    .getByLabel("Import MacroMap backup or JSON")
    .setInputFiles(path!);
  await expect(
    restored.getByRole("heading", { name: "Review import", exact: true }),
  ).toBeVisible();
  await restored
    .getByRole("button", { name: "Import as new copies", exact: true })
    .click();
  await expect(
    restored.getByText("Saved locally", { exact: true }),
  ).toBeVisible();
  const copy = (await readState(restored)).racks[0];
  expect(copy.id).not.toBe(original.id);
  expect(copy.macros[0].id).not.toBe(original.macros[0].id);
  expect(copy.macros[0].value).toBe(0.731);
  expect(copy.devices.map((d) => d.definition)).toEqual(
    original.devices.map((d) => d.definition),
  );
  expect(copy.pins.map((p) => [p.x, p.y, p.needsReview])).toEqual(
    original.pins.map((p) => [p.x, p.y, p.needsReview]),
  );
  expect(copy.variations.map((v) => Object.values(v.values))).toEqual(
    original.variations.map((v) => Object.values(v.values)),
  );
  expect(copy.assets.every((a) => !a.missing)).toBe(true);
  expect(copy.assets[0].id).not.toBe(original.assets[0].id);
  await restored
    .getByRole("button", { name: /Bass Movement imported/ })
    .click();
  await restored
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Chain", exact: true })
    .click();
  await expect(restored.getByAltText("Pre reference screenshot")).toBeVisible();
  await expect(
    restored.getByAltText("Post reference screenshot"),
  ).toBeVisible();
  await fresh.close();
});

test("form drafts survive navigation and Undo, and explicit discard resets visible notes", async ({
  page,
}) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  await page
    .getByLabel("Macro name", { exact: true })
    .fill("Uncommitted growl");
  await page
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Chain", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Macros", exact: true })
    .click();
  await expect(page.getByLabel("Macro name", { exact: true })).toHaveValue(
    "Uncommitted growl",
  );
  await page.getByRole("button", { name: "Save macro", exact: true }).click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByLabel("Macro name", { exact: true })).toHaveValue(
    "Growl",
  );
  await page
    .getByRole("navigation", { name: "MacroMap", exact: true })
    .getByRole("button", { name: "Build", exact: true })
    .click();
  const original = await page
    .getByRole("textbox", { name: "Rack notes", exact: true })
    .inputValue();
  await page
    .getByRole("textbox", { name: "Rack notes", exact: true })
    .fill("Discard this note");
  await page
    .getByRole("button", { name: "Discard drafts", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Rack notes", exact: true }),
  ).toHaveValue(original);
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
});

test("two-tab conflict retains the losing draft and recovers it as a new copy", async ({
  page,
  context,
}) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  const second = await context.newPage();
  await second.goto(new URL("/macromap", page.url()).href);
  await second.getByRole("button", { name: /Bass Movement · example/ }).click();
  await second
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  await page.getByLabel("Macro name", { exact: true }).fill("First tab saved");
  await page.getByRole("button", { name: "Save macro", exact: true }).click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await second
    .getByLabel("Macro name", { exact: true })
    .fill("Second tab retained");
  await second.getByRole("button", { name: "Save macro", exact: true }).click();
  await expect(second.getByRole("alert").first()).toContainText(
    "Another tab saved",
  );
  expect(
    (await readState(second)).racks[0].macros.find(
      (m) => m.name === "First tab saved",
    ),
  ).toBeTruthy();
  await second
    .getByRole("button", { name: "Save draft as new copy", exact: true })
    .click();
  await expect.poll(async () => (await readState(second)).racks.length).toBe(2);
  const library = await readState(second);
  expect(
    library.racks.some((r) =>
      r.macros.some((m) => m.name === "Second tab retained"),
    ),
  ).toBe(true);
  await second.close({ runBeforeUnload: false });
});

test("offline production shell reloads a saved rack", async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.MACROMAP_TEST_URL?.includes("3013"),
    "Production worker is deliberately disabled in development",
  );
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page
    .getByText("Local storage & offline access", { exact: true })
    .click();
  await expect(
    page.getByText("Offline shell ready", { exact: false }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Bass Movement · example/ }).click();
  await expect(
    page.getByRole("button", { name: "Slot 3: Growl", exact: true }),
  ).toBeVisible();
  await context.setOffline(false);
});

test("failed writes retain recoverable drafts and retry without replacing saved data", async ({
  page,
}) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    Object.assign(window, {
      restoreMacroMapPut: () => {
        IDBObjectStore.prototype.put = original;
      },
    });
    IDBObjectStore.prototype.put = function () {
      throw new DOMException(
        "Injected storage quota failure",
        "QuotaExceededError",
      );
    };
  });
  await page.getByLabel("Macro name", { exact: true }).fill("Recovered growl");
  await page.getByRole("button", { name: "Save macro", exact: true }).click();
  await expect(
    page.getByText("Unsaved draft — recovery available", { exact: true }),
  ).toBeVisible();
  expect((await readState(page)).racks[0].macros[2].name).toBe("Growl");
  await page.evaluate(() =>
    (
      window as unknown as { restoreMacroMapPut: () => void }
    ).restoreMacroMapPut(),
  );
  await page.getByRole("button", { name: "Retry save", exact: true }).click();
  await expect
    .poll(async () => (await readState(page)).racks[0].macros[2].name)
    .toBe("Recovered growl");
});

test("an unreadable initial record stays intact and a repaired record unlocks Reload", async ({
  page,
}) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  const saved = await readState(page);
  const replace = async (value: unknown) =>
    page.evaluate(
      (record) =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open("finish-five-macromap");
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("library", "readwrite");
            tx.objectStore("library").put(record, "current");
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
      value,
    );
  await replace({
    schemaVersion: 99,
    revision: 0,
    racks: [{ important: "do not delete" }],
  });
  await page.reload();
  await expect(
    page.getByText("Library unavailable — data preserved", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "+ New rack", exact: true }),
  ).toBeDisabled();
  expect((await readState(page)).schemaVersion).toBe(99);
  await replace(saved);
  await page.getByRole("button", { name: "Reload saved", exact: true }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "+ New rack", exact: true }),
  ).toBeEnabled();
  expect((await readState(page)).racks[0].id).toBe(saved.racks[0].id);
});

test("fifty completed commands can be undone and redone", async ({ page }) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  for (let i = 1; i <= 50; i++) {
    await page.getByLabel("Macro name", { exact: true }).fill(`Growl ${i}`);
    await page.getByRole("button", { name: "Save macro", exact: true }).click();
    await expect(
      page.getByText("Saved locally", { exact: true }),
    ).toBeVisible();
  }
  for (let i = 0; i < 50; i++) {
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(
      page.getByText("Saved locally", { exact: true }),
    ).toBeVisible();
  }
  expect((await readState(page)).racks[0].macros[2].name).toBe("Growl");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.getByLabel("Macro name", { exact: true })).toHaveValue(
    "Growl 1",
  );
});

test("keyboard modal focus and browser Back keep the selected macro", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  const move = page.getByRole("button", { name: "+ Add mapping", exact: true });
  await move.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => !!document.activeElement?.closest('[role="dialog"]'),
      ),
    ).toBe(true);
  }
  await page.screenshot({
    path: "docs/qa/macromap/mapping-dialog-390.png",
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(move).toBeFocused();
  await move.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Slot 3: Growl", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("touch Arrange swaps macro identities without changing values", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto(
    process.env.MACROMAP_TEST_URL
      ? new URL("/macromap", process.env.MACROMAP_TEST_URL).href
      : "http://127.0.0.1:3012/macromap",
  );
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .tap();
  await page.getByRole("button", { name: "Arrange", exact: true }).tap();
  const a = await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .boundingBox();
  const b = await page
    .getByRole("button", { name: "Slot 6: Air", exact: true })
    .boundingBox();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: a!.x + a!.width / 2, y: a!.y + a!.height / 2 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(
    page.getByRole("button", { name: "Slot 6: Growl", exact: true }),
  ).toBeVisible();
  const rack = (await readState(page)).racks[0];
  expect(rack.slots[5]).toBe(rack.macros[2].id);
  expect(rack.macros[2].value).toBe(0.58);
  expect(rack.slots[2]).toBe(rack.macros[5].id);
  await page.getByRole("button", { name: "Undo", exact: true }).tap();
  await expect(
    page.getByRole("button", { name: "Slot 3: Growl", exact: true }),
  ).toBeVisible();
  await context.close();
});

test("opt-in 16-macro reference overview at each required width", async ({
  page,
}) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Slot 3: Growl", exact: true })
    .click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  for (const width of [360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `docs/qa/macromap/example-${width}.png`,
      fullPage: false,
    });
  }
});

test("a secondary pointer cannot release another pointer’s macro drag", async ({
  page,
}) => {
  await page.goto("/macromap");
  await page
    .getByRole("button", { name: "Load example rack", exact: true })
    .click();
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  const source = page.getByRole("button", {
    name: "Slot 3: Growl",
    exact: true,
  });
  const target = page.getByRole("button", { name: "Slot 6: Air", exact: true });
  const a = (await source.boundingBox())!;
  const b = (await target.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await target.evaluate(
    (node, point) =>
      node.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 999,
          isPrimary: false,
          clientX: point.x + point.width / 2,
          clientY: point.y + point.height / 2,
        }),
      ),
    b,
  );
  await expect(source).toBeVisible();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.up();
  await expect(
    page.getByRole("button", { name: "Slot 6: Growl", exact: true }),
  ).toBeVisible();
});
