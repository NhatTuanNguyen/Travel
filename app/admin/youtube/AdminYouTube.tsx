"use client";

import { useId, useState, type FormEvent } from "react";
import { CirclePlay, RotateCw, X, ShieldCheck, Link2 } from "lucide-react";
import { parseYouTubeVideo, youtubeEmbedUrl, type YouTubeVideo } from "../../lib/admin/youtube";
import styles from "./YouTube.module.css";

export default function AdminYouTube({ visible }: { visible: boolean }) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const [input, setInput] = useState("");
  const [video, setVideo] = useState<YouTubeVideo | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  function play(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseYouTubeVideo(input);
    if (!parsed) {
      setError("Link không hợp lệ. Hãy nhập link YouTube hoặc ID video 11 ký tự.");
      return;
    }
    setError("");
    setVideo(parsed);
    setRevision((value) => value + 1);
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
        {error && <p id={errorId} className={styles.error} role="alert">{error}</p>}
      </form>

      <section className={styles.playerCard} aria-label="Trình xem video">
        {video && visible ? (
          <>
            <div className={styles.player}>
              <iframe
                key={revision}
                title="Video YouTube"
                src={youtubeEmbedUrl(video)}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
            <div className={styles.toolbar}>
              <span>Video: <strong>{video.id}</strong></span>
              <div className={styles.actions}>
                <button type="button" onClick={() => setRevision((value) => value + 1)}>
                  <RotateCw aria-hidden="true" /> Tải lại
                </button>
                <button type="button" onClick={() => { setVideo(null); setInput(""); setError(""); }}>
                  <X aria-hidden="true" /> Đóng
                </button>
              </div>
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
          <strong>Trình phát nhúng ưu tiên quyền riêng tư</strong>
          <p>ViVu không tải xuống hay lưu lịch sử xem. Video được phát trực tiếp qua
          YouTube ở chế độ nhúng tăng cường quyền riêng tư. Video không hỗ trợ nhúng
          hoặc mạng chặn trình phát có thể không xem được.</p>
        </div>
      </div>
    </div>
  );
}
