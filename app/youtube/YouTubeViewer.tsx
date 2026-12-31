"use client";

import { useCallback, useId, useRef, useState, type FormEvent } from "react";
import { CirclePlay, RotateCw, X, ShieldCheck, Link2, ExternalLink } from "lucide-react";
import { parseYouTubeVideo, youtubeWatchUrl, type YouTubeVideo, type YouTubeEmbedMode } from "../lib/youtube/video";
import { formatPosition, parseResumePosition, playerErrorMessage, type PlaybackStatus } from "../lib/youtube/playback";
import { YouTubePlayer } from "./YouTubePlayer";
import styles from "./YouTube.module.css";

const statusLabel: Record<PlaybackStatus, string> = {
  connecting: "Đang mở trình phát", ready: "Sẵn sàng",
  playing: "Đang phát", paused: "Tạm dừng", buffering: "Đang tải video",
  stalled: "Luồng phát bị gián đoạn", ended: "Đã phát hết",
  untracked: "Không theo dõi được trạng thái", error: "Lỗi phát video",
};

export default function YouTubeViewer() {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const modeId = useId();
  const [mode, setMode] = useState<YouTubeEmbedMode>("privacy");
  const [input, setInput] = useState("");
  const [video, setVideo] = useState<YouTubeVideo | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const checkpoint = useRef(0);
  const [position, setPosition] = useState(0);
  const [status, setStatus] = useState<PlaybackStatus>("connecting");
  const [playerError, setPlayerError] = useState<number>();
  const [resumeDraft, setResumeDraft] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState("");
  const resumeId = useId();
  const resumeErrorId = useId();
  const getStart = useCallback(() => checkpoint.current, []);
  const onProgress = useCallback((seconds: number) => {
    checkpoint.current = seconds;
    setPosition(seconds);
  }, []);
  const onStatus = useCallback((next: PlaybackStatus, code?: number) => {
    setStatus(next);
    setPlayerError(code);
  }, []);

  function loadAt(seconds: number) {
    checkpoint.current = seconds;
    setPosition(seconds);
    setResumeDraft(null);
    setResumeError("");
    setStatus("connecting");
    setPlayerError(undefined);
    setRevision((value) => value + 1);
  }

  function reload() {
    const seconds = resumeDraft === null
      ? checkpoint.current : parseResumePosition(resumeDraft);
    if (seconds === null) {
      setResumeError("Nhập số giây hoặc phút:giây hợp lệ, ví dụ 1:00.");
      return;
    }
    loadAt(seconds);
  }

  function play(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseYouTubeVideo(input);
    if (!parsed) {
      setError("Link không hợp lệ. Hãy nhập link YouTube hoặc ID video 11 ký tự.");
      return;
    }
    setError("");
    setVideo(parsed);
    loadAt(parsed.start);
  }

  return (
    <div className={styles.viewer}>
      <form className={styles.form} onSubmit={play} noValidate>
        <div className={styles.formTitle}>
          <span className={styles.linkIcon}><Link2 aria-hidden="true" /></span>
          <div>
            <h2>Thêm video</h2>
            <p id={hintId}>Dán link video, Shorts, Live hoặc ID YouTube.</p>
          </div>
        </div>
        <label htmlFor={inputId}>Link YouTube</label>
        <div className={styles.inputRow}>
          <input
            id={inputId}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              if (error) setError("");
            }}
            placeholder="https://www.youtube.com/watch?v=..."
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={2048}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? hintId + " " + errorId : hintId}
          />
          <button type="submit"><CirclePlay aria-hidden="true" /> Xem video</button>
        </div>
        <div className={styles.modeRow}>
          <div>
            <label htmlFor={modeId}>Chế độ trình phát</label>
            <select id={modeId} value={mode} onChange={event => {
              const next = event.target.value === "standard" ? "standard" : "privacy";
              if (next === mode) return;
              setMode(next);
              if (video) loadAt(checkpoint.current);
            }}>
              <option value="privacy">Ưu tiên riêng tư (mặc định)</option>
              <option value="standard">Nhúng YouTube chuẩn</option>
            </select>
          </div>
          <p className={styles.playerHint}>{mode === "privacy"
            ? "Sử dụng youtube-nocookie.com."
            : "Sử dụng youtube.com; YouTube có thể dùng cookie. Không thay đổi quyền phát hay chính sách mạng."} Khi đổi chế độ, video tải lại tại mốc đã xem.</p>
        </div>
        {error && <p id={errorId} className={styles.error} role="alert">{error}</p>}
      </form>

      <section className={styles.playerCard} aria-label="Trình xem video">
        {video ? (
          <>
            <YouTubePlayer key={video.id + ":" + revision} videoId={video.id} mode={mode}
              getStart={getStart} onProgress={onProgress} onStatus={onStatus} />
            <div className={styles.toolbar}>
              <span className={styles.playbackStatus} data-status={status} role="status">
                {statusLabel[status]}
              </span>
              <span>Video: <strong>{video.id}</strong></span>
              <button className={styles.closePlayer} type="button" onClick={() => {
                setVideo(null); setInput(""); setError(""); setResumeDraft(null); setResumeError("");
              }}>
                <X aria-hidden="true" /> Đóng
              </button>
            </div>
            <div className={styles.watchRow}>
              <a href={youtubeWatchUrl({id: video.id, start: position})} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Mở trên YouTube</a>
              {status === "error" && playerError !== undefined && <small>Mã lỗi YouTube: {playerError}</small>}
            </div>
            {status === "stalled" && <p className={styles.playerWarning} role="alert">
              Luồng phát không tiến triển trong 15 giây. Thử tải lại từ mốc bên dưới.
            </p>}
            {status === "error" && <p className={styles.playerWarning} role="alert">
              {playerErrorMessage(playerError ?? 0)}
            </p>}
            {status === "untracked" && <p className={styles.playerHint}>
              Không kết nối được API theo dõi. Bạn vẫn có thể dùng trình phát và nhập mốc xem thủ công nếu bị gián đoạn.
            </p>}
            <div className={styles.resume}>
              <label htmlFor={resumeId}>Mốc tiếp tục <small>(phút:giây)</small></label>
              <div className={styles.resumeRow}>
                <input id={resumeId} inputMode="text" placeholder="1:00"
                  value={resumeDraft ?? formatPosition(position)}
                  onChange={event => { setResumeDraft(event.target.value); setResumeError(""); }}
                  aria-invalid={Boolean(resumeError)} aria-describedby={resumeError ? resumeErrorId : undefined} />
                <button type="button" onClick={reload}><RotateCw aria-hidden="true" /> Tiếp tục từ mốc</button>
              </div>
              {resumeError && <p id={resumeErrorId} className={styles.error} role="alert">{resumeError}</p>}
              <p className={styles.playerHint}>Nếu màn hình đen ngay cả khi thời gian vẫn chạy, nhập mốc bạn vừa xem rồi tải lại. Nếu lỗi lặp lại, kiểm tra quyền phát nhúng và kết nối mạng.</p>
            </div>
          </>
        ) : (
          <div className={styles.empty}>
            <span className={styles.playIcon}><CirclePlay aria-hidden="true" /></span>
            <h2>Chưa có video</h2>
            <p>Dán link ở trên rồi chọn Xem video để bắt đầu.</p>
          </div>
        )}
      </section>

      <div className={styles.note}>
        <ShieldCheck aria-hidden="true" />
        <div>
          <strong>Trình phát nhúng chính thức của YouTube</strong>
          <p>ViVu không tải xuống hay lưu lịch sử xem. Video được phát trực tiếp qua
          YouTube. Mặc định dùng chế độ nhúng tăng cường quyền riêng tư; bạn có thể chọn chế độ nhúng chuẩn để kiểm tra tương thích. Video không hỗ trợ nhúng
          hoặc mạng chặn trình phát có thể không xem được.</p>
        </div>
      </div>
    </div>
  );
}
