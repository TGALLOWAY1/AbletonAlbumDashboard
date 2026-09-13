import { type Asset, type Rack, type Target, uid } from "./model";
export const IMAGE_LIMIT = 10 * 1024 * 1024;
// Inspect encoded dimensions before decoding to avoid huge image allocations.
export function inspectImage(bytes: Uint8Array): {
  mime: Asset["mime"];
  width: number;
  height: number;
} {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0,
    height = 0;
  let mime: Asset["mime"];
  if (
    bytes.length >= 24 &&
    bytes[0] === 137 &&
    String.fromCharCode(...bytes.slice(1, 4)) === "PNG" &&
    v.getUint32(4) === 0x0d0a1a0a
  ) {
    mime = "image/png";
    width = v.getUint32(16);
    height = v.getUint32(20);
  } else if (bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216) {
    mime = "image/jpeg";
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 255) throw new Error("Malformed JPEG");
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const length = v.getUint16(offset);
      if (length < 2 || offset + length > bytes.length)
        throw new Error("Malformed JPEG segment");
      if (
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker)
      ) {
        height = v.getUint16(offset + 3);
        width = v.getUint16(offset + 5);
        break;
      }
      offset += length;
    }
  } else if (
    bytes.length >= 30 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    mime = "image/webp";
    const tag = String.fromCharCode(...bytes.slice(12, 16));
    if (tag === "VP8X") {
      if (bytes[20] & 2)
        throw new Error("Animated screenshots are not supported");
      width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
      height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    } else if (tag === "VP8 ") {
      width = v.getUint16(26, true) & 0x3fff;
      height = v.getUint16(28, true) & 0x3fff;
    } else if (tag === "VP8L") {
      const bits = v.getUint32(21, true);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
    }
  } else
    throw new Error(
      "Use a PNG, JPEG or WebP image. HEIC, SVG and HTML are not supported; export a PNG or JPEG first.",
    );
  if (!width || !height || width * height > 25000000)
    throw new Error(
      "Image dimensions exceed the 25 megapixel limit or are invalid",
    );
  return { mime: mime!, width, height };
}
async function canvasBlob(bitmap: ImageBitmap, longEdge: number) {
  const scale = Math.min(1, longEdge / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * scale));
  c.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Image processing unavailable");
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error("Could not encode screenshot")),
      "image/webp",
      0.9,
    ),
  );
  return { blob, width: c.width, height: c.height };
}
export async function prepareImage(file: Blob): Promise<Asset> {
  if (!file.size || file.size > IMAGE_LIMIT)
    throw new Error("Screenshots must be between 1 byte and 10 MB");
  inspectImage(new Uint8Array(await file.arrayBuffer()));
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      "This image could not be decoded. Try exporting a PNG or JPEG.",
    );
  }
  try {
    if (bitmap.width * bitmap.height > 25000000)
      throw new Error("Image exceeds 25 megapixels");
    const full = await canvasBlob(bitmap, 2560),
      thumb = await canvasBlob(bitmap, 320);
    if (full.blob.size > IMAGE_LIMIT)
      throw new Error("Processed screenshot exceeds 10 MB");
    return {
      id: uid(),
      mime: full.blob.type as Asset["mime"],
      width: full.width,
      height: full.height,
      bytes: full.blob.size,
      revision: 1,
      missing: false,
      blob: full.blob,
      thumbnail: thumb.blob,
    };
  } finally {
    bitmap.close();
  }
}
export function attachImage(r: Rack, deviceId: string, asset: Asset) {
  const d = r.devices.find((d) => d.id === deviceId)!;
  d.imageId = asset.id;
  const { blob: _blob, thumbnail: _thumbnail, ...meta } = asset;
  void _blob;
  void _thumbnail;
  r.assets.push(meta);
  for (const pin of r.pins.filter((p) => p.target.deviceId === deviceId)) {
    pin.imageId = asset.id;
    pin.imageRevision = asset.revision;
    pin.needsReview = true;
  }
}
export function placePin(r: Rack, target: Target, x: number, y: number) {
  const d = r.devices.find((d) => d.id === target.deviceId);
  const image = r.assets.find((a) => a.id === d?.imageId);
  if (!image || image.missing)
    throw new Error("Attach a screenshot before placing a pin");
  const existing = r.pins.find(
    (p) =>
      p.target.deviceId === target.deviceId &&
      p.target.parameterId === target.parameterId,
  );
  if (existing)
    Object.assign(existing, {
      x,
      y,
      needsReview: false,
      imageId: image.id,
      imageRevision: image.revision,
    });
  else
    r.pins.push({
      id: uid(),
      target,
      x,
      y,
      imageId: image.id,
      imageRevision: image.revision,
      needsReview: false,
    });
}
export function normalizedPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
) {
  return {
    x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
  };
}
