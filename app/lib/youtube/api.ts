"use client";

export interface YouTubePlayer {
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
}
type PlayerEvent<T = undefined> = { target: YouTubePlayer; data: T };
type YouTubeApi = {
  Player: new (iframe: HTMLIFrameElement, options: {
    events: {
      onReady: (event: PlayerEvent) => void;
      onStateChange: (event: PlayerEvent<number>) => void;
      onError: (event: PlayerEvent<number>) => void;
    };
  }) => YouTubePlayer;
};
type ApiWindow = Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};
let pending: Promise<YouTubeApi> | undefined;

// The official IFrame API is optional. If a content filter blocks the script,
// the native embed remains available and users can enter a manual resume time.
export function loadYouTubeApi(): Promise<YouTubeApi> {
  const w = window as ApiWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (pending) return pending;

  pending = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    const previous = w.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => fail(), 8_000);
    function cleanup() {
      clearTimeout(timeout);
      script.onerror = null;
      if (w.onYouTubeIframeAPIReady === ready) w.onYouTubeIframeAPIReady = previous;
    }
    function fail() {
      cleanup();
      script.remove();
      reject(new Error("YouTube IFrame API unavailable"));
    }
    function ready() {
      try { previous?.(); } catch { /* another callback must not block this one */ }
      if (!w.YT?.Player) { fail(); return; }
      cleanup();
      resolve(w.YT);
    }
    w.onYouTubeIframeAPIReady = ready;
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => {
    pending = undefined;
    throw error;
  });
  return pending;
}
