import {
  type Asset,
  type Library,
  emptyLibrary,
  validateLibrary,
} from "./model";
const DB_NAME = "finish-five-macromap";
export class ConflictError extends Error {
  constructor() {
    super(
      "Another tab saved a newer library. Your draft is retained. Export it or save it as a new copy before reloading.",
    );
  }
}
export function openDatabase(name = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("library");
      db.createObjectStore("assets", { keyPath: "id" });
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () =>
      reject(
        new Error(
          "Database upgrade blocked by another tab. Close that tab and retry; existing data has been preserved.",
        ),
      );
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}
export function readLibrary(db: IDBDatabase): Promise<Library> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("library", "readonly");
    const req = tx.objectStore("library").get("current");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      try {
        resolve(
          req.result === undefined
            ? emptyLibrary()
            : validateLibrary(req.result),
        );
      } catch (e) {
        reject(e);
      }
    };
  });
}
export function getAsset(
  db: IDBDatabase,
  id: string,
): Promise<Asset | undefined> {
  return new Promise((resolve, reject) => {
    const req = db.transaction("assets").objectStore("assets").get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export function commitLibrary(
  db: IDBDatabase,
  input: Library,
  expectedRevision: number,
  assets: Asset[] = [],
): Promise<Library> {
  const next = validateLibrary({ ...input, revision: expectedRevision + 1 });
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["library", "assets"], "readwrite");
    let failure: Error | null = null;
    const req = tx.objectStore("library").get("current");
    req.onsuccess = () => {
      try {
        if (req.result !== undefined) validateLibrary(req.result);
        if ((req.result?.revision ?? 0) !== expectedRevision) {
          failure = new ConflictError();
          tx.abort();
          return;
        }
        // Check asset references in the same transaction; no dangling successful save.
        for (const a of assets) tx.objectStore("assets").put(a);
        for (const meta of next.racks
          .flatMap((r) => r.assets)
          .filter((a) => !a.missing)) {
          const check = tx.objectStore("assets").get(meta.id);
          check.onsuccess = () => {
            if (failure) return;
            if (!check.result) {
              failure = new Error(
                "Screenshot asset missing. Export a recovery design before reloading.",
              );
              tx.abort();
            } else if (
              ["mime", "width", "height", "bytes", "revision"].some(
                (key) => check.result[key] !== meta[key as keyof typeof meta],
              ) ||
              check.result.blob?.size !== meta.bytes
            ) {
              failure = new Error(
                "Screenshot metadata does not match stored asset",
              );
              tx.abort();
            }
          };
        }
        tx.objectStore("library").put(next, "current");
      } catch (e) {
        failure =
          e instanceof Error
            ? e
            : new Error("Local write failed; data preserved");
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () =>
      reject(
        failure ??
          tx.error ??
          new Error(
            "Local save failed. Draft retained; export a recovery backup.",
          ),
      );
    tx.onerror = () => {
      /* onabort owns the rejection */
    };
  });
}
