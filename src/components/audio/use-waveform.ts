"use client";

import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { getSignedUrl } from "@/app/actions/versions";

/**
 * Shared player for audio stored in the private track-audio bucket: fetches a
 * signed URL, plays it, and draws a waveform into `containerRef`. Used by
 * VersionItem and SunoCandidateItem.
 *
 * Playing and drawing are deliberately two separate things. Left to itself,
 * wavesurfer downloads the whole file, decodes it with Web Audio and only then
 * reports "ready" — so a file the decoder refused (it is stricter than the
 * `<audio>` element, notably about m4a) left the Play button disabled for
 * good, with nothing on screen to say why. Here the `<audio>` element is ours
 * and streams the URL itself: Play unlocks as soon as the element has the
 * file's metadata, and a failed decode costs the waveform, not the playback.
 * `failed` is the element itself giving up, which the caller says out loud.
 */
export function useWaveform(
  storagePath: string,
  initialDuration: number | null = null,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const mediaRef = useRef<HTMLAudioElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState<number | null>(initialDuration);

  useEffect(() => {
    if (!storagePath) return;
    let cancelled = false;
    let ws: WaveSurfer | null = null;
    let media: HTMLAudioElement | null = null;
    (async () => {
      try {
        const url = await getSignedUrl(storagePath);
        if (cancelled || !containerRef.current) return;
        media = new Audio();
        mediaRef.current = media;
        media.preload = "metadata";
        media.addEventListener("loadedmetadata", () => {
          if (cancelled || !media) return;
          setReady(true);
          if (Number.isFinite(media.duration)) setDuration(media.duration);
        });
        media.addEventListener("error", () => {
          if (cancelled) return;
          console.error("Audio playback failed", storagePath, media?.error);
          setReady(false);
          setFailed(true);
        });
        media.src = url;
        ws = WaveSurfer.create({
          container: containerRef.current,
          media,
          waveColor: "#4a5568",
          progressColor: "#4ade80",
          cursorColor: "#fbbf24",
          barWidth: 2,
          barRadius: 2,
          height: 56,
          normalize: true,
        });
        wsRef.current = ws;
        ws.on("play", () => setPlaying(true));
        ws.on("pause", () => setPlaying(false));
        ws.on("finish", () => setPlaying(false));
        // No `ws.load()`: handed an element that already has a source,
        // wavesurfer fetches that same URL for the waveform by itself and
        // leaves the element alone. A second load would only abort the first.
        ws.on("error", (e) => {
          if (!cancelled) console.warn("Waveform unavailable", storagePath, e);
        });
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      ws?.destroy();
      wsRef.current = null;
      mediaRef.current = null;
      // wavesurfer does not tear down an element it was handed.
      if (media) {
        media.pause();
        media.removeAttribute("src");
        media.load();
      }
      setReady(false);
      setFailed(false);
      setPlaying(false);
    };
  }, [storagePath]);

  const toggle = () => {
    const ws = wsRef.current;
    if (!ws || !ready) return;
    if (playing) ws.pause();
    else ws.play().catch((e) => console.error(e));
  };

  const pause = () => {
    wsRef.current?.pause();
  };

  /**
   * The playhead, read straight off the element. Deliberately not state: a
   * list of bounces has one of these hooks per row, and a `timeupdate` that
   * re-rendered each of them four times a second would be paid by rows that
   * never show the time. A caller that draws the playhead subscribes to the
   * element itself (`mediaRef`, once `ready`).
   */
  const getTime = (): number | null => {
    const media = mediaRef.current;
    return media && Number.isFinite(media.currentTime) ? media.currentTime : null;
  };

  /** Move the playhead. Does not start or stop playback. */
  const seek = (seconds: number) => {
    const media = mediaRef.current;
    if (!media || !ready) return;
    const max = Number.isFinite(media.duration) ? media.duration : seconds;
    media.currentTime = Math.min(Math.max(0, seconds), max);
  };

  return {
    containerRef,
    mediaRef,
    ready,
    failed,
    playing,
    duration,
    toggle,
    pause,
    getTime,
    seek,
  };
}

/** What a row prints in place of a waveform when its file will not play. */
export const AUDIO_PLAYBACK_FAILED_MESSAGE =
  "This browser can't play this file.";

export function formatDuration(seconds: number | null): string {
  if (seconds == null) return "—:—";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
