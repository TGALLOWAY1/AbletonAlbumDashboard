import { describe, it, expect } from "vitest";
import "fake-indexeddb/auto";
import {
  createRack,
  createMacro,
  moveMacro,
  duplicateRack,
  clearMacro,
  runCommand,
} from "../commands";
import { emptyLibrary, validateLibrary, uid } from "../model";
import {
  openDatabase,
  commitLibrary,
  readLibrary,
  ConflictError,
} from "../storage";
describe("persistent macro core", () => {
  it("moves identities and values rather than copying slots", () => {
    const r = createRack("Bass Movement"),
      growl = createMacro(r, 2, "Growl"),
      air = createMacro(r, 5, "Air");
    growl.value = 0.583;
    r.variations.push({ id: uid(), name: "Drop", values: { [growl.id]: 0.9 } });
    moveMacro(r, growl.id, 5);
    expect(r.slots[5]).toBe(growl.id);
    expect(r.slots[2]).toBe(air.id);
    expect(r.macros[0].value).toBe(0.583);
    expect(r.variations[0].values[growl.id]).toBe(0.9);
    validateLibrary({ ...emptyLibrary(), racks: [r] });
  });
  it("validates uniqueness and preserves state on invalid commands", () => {
    const l = emptyLibrary();
    const r = createRack("A");
    createMacro(r, 0, "A");
    l.racks.push(r);
    expect(() =>
      runCommand(l, (l) => {
        l.racks[0].slots[1] = l.racks[0].slots[0];
      }),
    ).toThrow();
    expect(l.racks[0].slots[1]).toBeNull();
    expect(() => validateLibrary({ ...l, schemaVersion: 99 })).toThrow();
  });
  it("duplicates identities and clears variation entries", () => {
    const r = createRack("A"),
      m = createMacro(r, 2, "Growl");
    r.variations.push({ id: uid(), name: "Drop", values: { [m.id]: 0.8 } });
    const copy = duplicateRack(r);
    expect(copy.id).not.toBe(r.id);
    expect(copy.slots[2]).not.toBe(m.id);
    expect(copy.variations[0].values[copy.slots[2]!]).toBe(0.8);
    clearMacro(r, m.id);
    expect(r.variations[0].values).toEqual({});
  });
  it("commits and reloads atomically, rejecting stale tabs", async () => {
    const db = await openDatabase(`test-${uid()}`);
    const l = emptyLibrary();
    l.racks.push(createRack("Saved"));
    const saved = await commitLibrary(db, l, 0);
    expect((await readLibrary(db)).racks[0].name).toBe("Saved");
    await expect(commitLibrary(db, l, 0)).rejects.toBeInstanceOf(ConflictError);
    expect((await readLibrary(db)).revision).toBe(saved.revision);
    db.close();
  });
});
it("never overwrites an unreadable existing schema even at revision zero", async () => {
  const db = await openDatabase(`future-${uid()}`);
  await new Promise<void>((resolve) => {
    const tx = db.transaction("library", "readwrite");
    tx.objectStore("library").put(
      { schemaVersion: 99, revision: 0, racks: [{ important: "preserve me" }] },
      "current",
    );
    tx.oncomplete = () => resolve();
  });
  await expect(commitLibrary(db, emptyLibrary(), 0)).rejects.toThrow();
  const raw = await new Promise<{ schemaVersion: number }>((resolve) => {
    const req = db.transaction("library").objectStore("library").get("current");
    req.onsuccess = () => resolve(req.result);
  });
  expect(raw.schemaVersion).toBe(99);
  db.close();
});
