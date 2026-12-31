const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const WATCH_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
const SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const EMBED_HOSTS = new Set(["youtube-nocookie.com", "www.youtube-nocookie.com"]);

export type YouTubeVideo = { id: string; start: number };
export type YouTubeEmbedMode = "privacy" | "standard";

function parseStart(value: string | null): number {
  if (!value) return 0;
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : (() => {
        const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(value);
        return match
          ? Number(match[1] || 0) * 3600 +
              Number(match[2] || 0) * 60 + Number(match[3] || 0)
          : 0;
      })();
  return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 2147483647
    ? seconds
    : 0;
}

// Parse only known YouTube video URLs or a video ID. Never return the supplied
// URL as an iframe src: any outgoing URL is built from a validated ID.
export function parseYouTubeVideo(input: string): YouTubeVideo | null {
  const value = input.trim();
  if (VIDEO_ID.test(value)) return { id: value, start: 0 };
  if (!value || value.length > 2048 || /[\s\\]/.test(value)) return null;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : "https://" + value);
  } catch {
    return null;
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username || url.password || url.port
  ) return null;

  const host = url.hostname;
  let id: string | null = null;
  if (SHORT_HOSTS.has(host)) {
    id = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  } else if (WATCH_HOSTS.has(host)) {
    if (url.pathname === "/watch" && url.searchParams.getAll("v").length === 1)
      id = url.searchParams.get("v");
    else
      id = /^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  } else if (EMBED_HOSTS.has(host)) {
    id = /^\/embed\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  }
  if (!id || !VIDEO_ID.test(id)) return null;

  return {
    id,
    start: parseStart(
      url.searchParams.get("start") ??
      url.searchParams.get("t") ??
      new URLSearchParams(url.hash.slice(1)).get("t"),
    ),
  };
}

export function youtubeEmbedUrl(video: YouTubeVideo, origin?: string, mode: YouTubeEmbedMode = "privacy"): string {
  const host = mode === "standard" ? "www.youtube.com" : "www.youtube-nocookie.com";
  const url = new URL("https://" + host + "/embed/" + video.id);
  url.searchParams.set("rel", "0");
  url.searchParams.set("playsinline", "1");
  if (video.start > 0) url.searchParams.set("start", String(video.start));
  if (origin) {
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("origin", origin);
  }
  return url.toString();
}

// Only link to the official watch page. No proxy or alternative streaming.
export function youtubeWatchUrl(video: YouTubeVideo): string {
  const url = new URL("https://www.youtube.com/watch");
  url.searchParams.set("v", video.id);
  if (video.start > 0) url.searchParams.set("t", String(video.start));
  return url.toString();
}
