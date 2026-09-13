import { describe, it, expect } from "vitest";
import "fake-indexeddb/auto";
import {
  inspectImage,
  attachImage,
  placePin,
  normalizedPoint,
} from "../images";
import { createRack, createMacro, duplicateRack } from "../commands";
import { addDevice, createMapping, deleteDevice } from "../mapping-domain";
import { CATALOG } from "../catalog";
import { type Asset, emptyLibrary, uid, validateLibrary } from "../model";
import { openDatabase, commitLibrary, readLibrary, getAsset } from "../storage";
const asset = (): Asset => ({
  id: uid(),
  mime: "image/png",
  width: 100,
  height: 50,
  bytes: 10,
  revision: 1,
  missing: false,
  blob: new Blob(["test bytes"]),
  thumbnail: new Blob(["thumb"]),
});
describe("screenshot ownership and pins", () => {
  it("normalizes against image content bounds", () => {
    expect(
      normalizedPoint(180, 90, { left: 100, top: 50, width: 200, height: 100 }),
    ).toEqual({ x: 0.4, y: 0.4 });
  });
  it("rejects active content and oversized image headers before decoding", () => {
    expect(() =>
      inspectImage(new TextEncoder().encode('<svg onload="alert(1)">')),
    ).toThrow();
    const bytes = new Uint8Array(24);
    bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
    const v = new DataView(bytes.buffer);
    v.setUint32(16, 10000);
    v.setUint32(20, 10000);
    expect(() => inspectImage(bytes)).toThrow("25 megapixel");
  });
  it("replaces images with review, preserves pins and duplicates targets", () => {
    const r = createRack("A"),
      d = addDevice(r, CATALOG[0], "Pre"),
      m = createMacro(r, 2, "Growl");
    const map = createMapping(r, m.id, {
      deviceId: d.id,
      moduleInstancePath: [],
      parameterId: "gain",
    });
    const first = asset();
    attachImage(r, d.id, first);
    placePin(r, map.target, 0.2, 0.4);
    const second = asset();
    attachImage(r, d.id, second);
    expect(r.pins[0].needsReview).toBe(true);
    expect(r.pins[0].imageId).toBe(second.id);
    const copy = duplicateRack(r);
    expect(copy.pins[0].target.deviceId).not.toBe(d.id);
    expect(copy.assets).toEqual(r.assets);
    validateLibrary({ ...emptyLibrary(), racks: [r, copy] });
  });
  it("keeps assets for undo, commits dependencies and rejects missing bytes", async () => {
    const db = await openDatabase(`images-${uid()}`),
      r = createRack("A"),
      d = addDevice(r, CATALOG[0], "Pre"),
      a = asset();
    attachImage(r, d.id, a);
    const l = { ...emptyLibrary(), racks: [r] };
    await expect(commitLibrary(db, l, 0)).rejects.toThrow("asset missing");
    expect((await readLibrary(db)).racks).toHaveLength(0);
    await commitLibrary(db, l, 0, [a]);
    const next = structuredClone(l);
    deleteDevice(next.racks[0], d.id);
    await commitLibrary(db, next, 1);
    expect(await getAsset(db, a.id)).toBeDefined();
    await commitLibrary(db, l, 2);
    expect((await readLibrary(db)).racks[0].devices[0].imageId).toBe(a.id);
    db.close();
  });
});
