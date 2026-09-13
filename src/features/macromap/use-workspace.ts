"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Asset, type Library, emptyLibrary } from "./model";
import { runCommand, duplicateRack, type Command } from "./commands";
import { openDatabase, readLibrary, commitLibrary, getAsset } from "./storage";
import { hasDrafts } from "./drafts";
import { useToast } from "@/components/toast";
export function useWorkspace() {
  const [library, setLibrary] = useState<Library>(emptyLibrary);
  const [status, setStatus] = useState("Loading local library…");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [historyFlags, setHistoryFlags] = useState({
    canUndo: false,
    canRedo: false,
  });
  const db = useRef<IDBDatabase | null>(null);
  const current = useRef(library),
    revision = useRef(0),
    working = useRef(false);
  const undo = useRef<Library[]>([]),
    redo = useRef<Library[]>([]),
    pendingAssets = useRef<Asset[]>([]);
  const { toast } = useToast();
  useEffect(() => {
    let canceled = false;
    openDatabase()
      .then(async (d) => {
        if (canceled) {
          d.close();
          return;
        }
        db.current = d;
        const lib = await readLibrary(d);
        if (!canceled) {
          current.current = lib;
          revision.current = lib.revision;
          setLibrary(lib);
          setReady(true);
          setStatus("Saved locally");
        }
      })
      .catch((e) => {
        if (!canceled) {
          setError(String(e.message ?? e));
          setStatus("Library unavailable — data preserved");
        }
      });
    return () => {
      canceled = true;
      db.current?.close();
    };
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (working.current || error || hasDrafts()) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [error]);
  const save = useCallback(
    async (next: Library, assets: Asset[] = []) => {
      if (!db.current || working.current || !ready) return false;
      working.current = true;
      setHistoryFlags({
        canUndo: undo.current.length > 0,
        canRedo: redo.current.length > 0,
      });
      setBusy(true);
      setError("");
      setStatus("Saving…");
      current.current = next;
      setLibrary(next);
      pendingAssets.current = [...pendingAssets.current, ...assets];
      try {
        const saved = await commitLibrary(
          db.current,
          next,
          revision.current,
          pendingAssets.current,
        );
        current.current = saved;
        revision.current = saved.revision;
        setLibrary(saved);
        pendingAssets.current = [];
        setStatus("Saved locally");
        return true;
      } catch (e) {
        const message = e instanceof Error ? e.message : "Local save failed";
        setError(message);
        setStatus("Unsaved draft — recovery available");
        toast(message);
        return false;
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [toast, ready],
  );
  const execute = useCallback(
    async (command: Command, assets: Asset[] = []) => {
      if (!ready || working.current || error) return false;
      try {
        const next = runCommand(current.current, command);
        undo.current.push(current.current);
        if (undo.current.length > 60) undo.current.shift();
        redo.current = [];
        return await save(next, assets);
      } catch (e) {
        toast(e instanceof Error ? e.message : "Invalid change");
        return false;
      }
    },
    [ready, error, save, toast],
  );
  async function history(direction: "undo" | "redo") {
    if (working.current || error) return;
    const from = direction === "undo" ? undo : redo,
      to = direction === "undo" ? redo : undo;
    const next = from.current.pop();
    if (!next) return;
    to.current.push(current.current);
    await save(next);
  }
  async function reload() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      db.current ??= await openDatabase();
      const lib = await readLibrary(db.current);
      current.current = lib;
      revision.current = lib.revision;
      setLibrary(lib);
      setError("");
      setReady(true);
      setStatus("Saved locally");
      undo.current = [];
      redo.current = [];
      pendingAssets.current = [];
      setHistoryFlags({ canUndo: false, canRedo: false });
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not reload the local library";
      setError(message);
      setStatus("Reload failed — data preserved");
      toast(message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function recoverAsCopy(rackId: string) {
    if (!db.current || working.current) return false;
    try {
      const latest = await readLibrary(db.current);
      const draft = current.current.racks.find((r) => r.id === rackId);
      if (!draft) return false;
      latest.racks.push(duplicateRack(draft));
      revision.current = latest.revision;
      undo.current = [];
      redo.current = [];
      return await save(latest);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Recovery failed");
      return false;
    }
  }
  const loadAsset = useCallback(
    async (id: string) =>
      pendingAssets.current.find((a) => a.id === id) ??
      (db.current ? await getAsset(db.current, id) : undefined),
    [],
  );
  return {
    recoverAsCopy,
    loadAsset,
    library,
    execute,
    history,
    reload,
    retry: () => save(current.current),
    status,
    error,
    ready,
    busy,
    ...historyFlags,
    db,
    pendingAssets,
  };
}
