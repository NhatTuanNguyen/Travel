export const STALL_MS = 15_000;
export const PLAYER_STATE = {
  unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5,
} as const;

export type PlaybackStatus = "connecting" | "ready" | "playing" | "paused" |
  "buffering" | "stalled" | "ended" | "untracked" | "error";

export function formatPosition(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remaining = String(whole % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remaining}`
    : `${minutes}:${remaining}`;
}

export function parseResumePosition(value: string): number | null {
  const text = value.trim();
  let seconds: number;
  if (/^\d+$/.test(text)) seconds = Number(text);
  else if (/^\d{1,6}:\d{2}(?::\d{2})?$/.test(text)) {
    const parts = text.split(":").map(Number);
    if (parts.slice(1).some(part => part >= 60)) return null;
    seconds = parts.reduce((sum, part) => sum * 60 + part, 0);
  } else return null;
  return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 2147483647 ? seconds : null;
}

export type PlaybackSample = { position: number; since: number; status: PlaybackStatus };

export function samplePlayback(
  previous: PlaybackSample, state: number, time: number, now: number,
): PlaybackSample {
  const position = Number.isFinite(time) && time >= 0 ? time : previous.position;
  const busy = state === PLAYER_STATE.playing || state === PLAYER_STATE.buffering;
  const previouslyBusy = ["playing", "buffering", "stalled"].includes(previous.status);
  // Buffering and playing can alternate without real progress. Do not restart
  // the watchdog on each event; only actual media time or user pause resets it.
  const since = !busy || !previouslyBusy || Math.abs(position - previous.position) >= .15
    ? now : previous.since;
  let status: PlaybackStatus = "ready";
  if (state === PLAYER_STATE.ended) status = "ended";
  else if (state === PLAYER_STATE.paused) status = "paused";
  else if (busy) status = now - since >= STALL_MS
    ? "stalled" : state === PLAYER_STATE.buffering ? "buffering" : "playing";
  return { position, since, status };
}

export function playerErrorMessage(code: number): string {
  if (code === 100) return "Video không còn tồn tại hoặc không công khai.";
  if (code === 101 || code === 150) return "Chủ sở hữu không cho phép phát nhúng video này.";
  if (code === 153) return "YouTube không xác minh được nguồn của trình phát.";
  if (code === 2) return "YouTube không nhận dạng được video hoặc tham số phát.";
  if (code === 5) return "Trình phát HTML5 không phát được luồng video.";
  return "YouTube báo lỗi phát video.";
}
