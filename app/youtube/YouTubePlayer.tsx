"use client";

import { useEffect, useRef } from "react";
import { youtubeEmbedUrl, type YouTubeEmbedMode } from "../lib/youtube/video";
import { loadYouTubeApi, type YouTubePlayer as Player } from "../lib/youtube/api";
import { samplePlayback, PLAYER_STATE, type PlaybackStatus } from "../lib/youtube/playback";
import styles from "./YouTube.module.css";

type Props = {
  videoId: string;
  mode: YouTubeEmbedMode;
  getStart: () => number;
  onProgress: (seconds: number) => void;
  onStatus: (status: PlaybackStatus, errorCode?: number) => void;
};

// Own the iframe inside this host: the official API destroys its DOM node,
// so React must not independently reconcile the same child.
export function YouTubePlayer({ videoId, mode, getStart, onProgress, onStatus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let alive = true, attached = false, errored = false, hasPlayed = false;
    let player: Player | undefined;
    const start = getStart();
    let sample = { position: start, since: Date.now(), status: "connecting" as PlaybackStatus };
    let timer: number | undefined;
    let readyTimeout: number | undefined;
    onStatus("connecting");

    const frame = document.createElement("iframe");
    frame.title = "Video YouTube";
    frame.src = youtubeEmbedUrl({ id: videoId, start }, window.location.origin, mode);
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    container.append(frame);
    const stopTracking = () => {
      if (timer !== undefined) window.clearInterval(timer);
      if (readyTimeout !== undefined) window.clearTimeout(readyTimeout);
    };
    const poll = (target: Player, state?: number) => {
      if (!alive || errored || !attached || document.visibilityState === "hidden") return;
      try {
        const observedState = state ?? target.getPlayerState();
        const next = samplePlayback(sample, observedState, target.getCurrentTime(), Date.now());
        if (observedState === PLAYER_STATE.playing) hasPlayed = true;
        if (hasPlayed && Math.floor(next.position) !== Math.floor(sample.position))
          onProgress(Math.floor(next.position));
        if (next.status !== sample.status) onStatus(next.status);
        sample = next;
      } catch {
        // Keep native controls intact when player telemetry is unavailable.
        sample = { ...sample, status: "untracked" };
        onStatus("untracked");
      }
    };
    const visibility = () => {
      // A suspended browser tab is not a playback failure.
      sample = { ...sample, since: Date.now() };
      if (player && attached && document.visibilityState !== "hidden") poll(player);
    };
    document.addEventListener("visibilitychange", visibility);
    void loadYouTubeApi().then(api => {
      if (!alive) return;
      readyTimeout = window.setTimeout(() => {
        if (alive && !attached && !errored) {
          sample = { ...sample, status: "untracked" };
          onStatus("untracked");
        }
      }, 8_000);
      player = new api.Player(frame, {
        events: {
          onReady: event => {
            if (!alive || errored) return;
            attached = true;
            if (readyTimeout !== undefined) clearTimeout(readyTimeout);
            sample = { ...sample, since: Date.now(), status: "ready" };
            onStatus("ready");
            poll(event.target);
            if (timer !== undefined) clearInterval(timer);
            timer = window.setInterval(() => poll(event.target), 2_000);
          },
          onStateChange: event => poll(event.target, event.data),
          onError: event => {
            if (!alive) return;
            errored = true;
            stopTracking();
            onStatus("error", event.data);
          },
        },
      });
    }).catch(() => {
      if (alive) onStatus("untracked");
    });
    return () => {
      alive = false;
      stopTracking();
      document.removeEventListener("visibilitychange", visibility);
      try { player?.destroy(); } catch { /* iframe may already be detached */ }
      frame.remove();
    };
  }, [videoId, mode, getStart, onProgress, onStatus]);

  return <div ref={host} className={styles.player} />;
}
