"use client";
import { TravelLink as Link } from "../components/TravelLink";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import {
  Camera,
  RotateCw,
  FlipHorizontal,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  SwitchCamera,
  Download,
  X,
  Timer,
  Share2,
  Save,
  ZoomIn,
  ZoomOut,
  Maximize,
  Minimize,
  Grid3X3,
} from "lucide-react";
import { PosePhotoGallery } from "../components/pose/PosePhotoGallery";
import { initialPosePhoto } from "../lib/pose/pose-photos";
import { PoseStage, type PoseStageHandle } from "../components/pose/PoseStage";
import { useCamera } from "../hooks/useCamera";
import { captureFrame, type PhotoFormat } from "../lib/pose/camera";
import { photoCrop, photoAspect, countdownRemaining, recommendedPose } from "../lib/pose/pose-math";
import {
  AlbumWriteUncertainError,
  canSharePhoto,
  downloadPhoto,
  fileForShare,
  photoFilename,
  saveTripPhoto,
  verifyTripPhoto,
} from "../lib/pose/album";
import { db } from "../lib/supabase/browser";
import styles from "../components/pose/PoseCamera.module.css";
import photoStyles from "../components/pose/PosePhotoGallery.module.css";

const landscapeQuery = "(orientation: landscape)";
const isLandscape = () => window.matchMedia(landscapeQuery).matches;
function subscribeOrientation(listener: () => void) {
  const query = window.matchMedia(landscapeQuery);
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }
  // Older WebKit uses the legacy MediaQueryList listener interface.
  query.addListener(listener);
  return () => query.removeListener(listener);
}
const serverOrientation = () => false;

type Captured = {
  id: string;
  blob: Blob;
  url: string;
  size: { width: number; height: number };
};
export function PoseCamera({
  tripId,
  userId,
  tripName,
  tripPlace,
}: {
  tripId: string;
  userId: string;
  tripName: string;
  tripPlace: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null),
    controls = useRef<PoseStageHandle | null>(null);
  const landscape = useSyncExternalStore(subscribeOrientation, isLandscape, serverOrientation);
  const camera = useCamera(videoRef);
  const stopCamera = camera.stop;
  const [reference, setReference] = useState(() => initialPosePhoto(recommendedPose(tripPlace))),
    uploadUrl = useRef<string | null>(null),
    uploadGeneration = useRef(0);
  const [opacity, setOpacity] = useState(40),
    [locked, setLocked] = useState(false),
    [flipped, setFlipped] = useState(false),
    [visible, setVisible] = useState(true);
  const [focused, setFocused] = useState(false),
    [grid, setGrid] = useState(false);
  const [timer, setTimer] = useState(0),
    [countdown, setCountdown] = useState(0),
    timerHandle = useRef<ReturnType<typeof setInterval> | null>(null);
  const [format, setFormat] = useState<PhotoFormat>("image/jpeg");
  const [capture, setCapture] = useState<Captured | null>(null),
    captureUrl = useRef<string | null>(null);
  const frameAspect = capture ? capture.size.width / capture.size.height : photoAspect(landscape);
  // Tiny/zero startup dimensions are not a usable capture source.
  const photoSize = camera.size.width >= 4 && camera.size.height >= 4
    ? photoCrop(camera.size.width, camera.size.height, landscape).size : null;
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false),
    [saveUncertain, setSaveUncertain] = useState(false),
    [exported, setExported] = useState(false);
  const [taking, setTaking] = useState(false);
  const takingRef = useRef(false),
    savingRef = useRef(false),
    generation = useRef(0),
    mounted = useRef(true);
  const albumPath = "/trips/" + encodeURIComponent(tripId) + "/album";
  const unsavedCapture = Boolean(capture && !saved && !exported);
  // Preview/save actions stay visible, even when capture was made in focus mode.
  const focusActive = focused && !capture;

  const cancelTimer = useCallback(() => {
    if (timerHandle.current) clearInterval(timerHandle.current);
    timerHandle.current = null;
    setCountdown(0);
  }, []);
  const invalidate = useCallback(() => {
    generation.current++;
    uploadGeneration.current++;
  }, []);
  useEffect(() => {
    mounted.current = true;
    const body = document.body,
      html = document.documentElement;
    const oldBody = {
      overflow: body.style.overflow,
      position: body.style.position,
      width: body.style.width,
      top: body.style.top,
      overscroll: body.style.overscrollBehavior,
    };
    const oldHtml = {
      overflow: html.style.overflow,
      overscroll: html.style.overscrollBehavior,
    };
    const scrollY = window.scrollY;
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.width = "100%";
    body.style.top = -scrollY + "px";
    body.style.overscrollBehavior = "none";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    return () => {
      mounted.current = false;
      invalidate();
      if (timerHandle.current) clearInterval(timerHandle.current);
      if (uploadUrl.current) URL.revokeObjectURL(uploadUrl.current);
      if (captureUrl.current) URL.revokeObjectURL(captureUrl.current);
      body.style.overflow = oldBody.overflow;
      body.style.position = oldBody.position;
      body.style.width = oldBody.width;
      body.style.top = oldBody.top;
      body.style.overscrollBehavior = oldBody.overscroll;
      html.style.overflow = oldHtml.overflow;
      html.style.overscrollBehavior = oldHtml.overscroll;
      window.scrollTo(0, scrollY);
    };
  }, [invalidate]);
  useEffect(() => {
    const stopForBackground = () => {
      cancelTimer();
      generation.current++;
      stopCamera();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") stopForBackground();
    };
    document.addEventListener("visibilitychange", onHidden);
    // pagehide also covers Safari's back/forward cache and browser history.
    window.addEventListener("pagehide", stopForBackground);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", stopForBackground);
    };
  }, [stopCamera, cancelTimer]);

  useEffect(() => {
    if (camera.status === "ready" || !timerHandle.current) return;
    const frame = requestAnimationFrame(cancelTimer);
    return () => cancelAnimationFrame(frame);
  }, [camera.status, cancelTimer]);

  function selectPose(src: string) {
    uploadGeneration.current++;
    if (uploadUrl.current) {
      URL.revokeObjectURL(uploadUrl.current);
      uploadUrl.current = null;
    }
    setReference(src);
    setLocked(false);
    setVisible(true);
    setFlipped(false);
    setError("");
  }
  async function chooseFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 25 * 1024 * 1024) {
      setError("Chọn tệp ảnh hợp lệ, dung lượng dưới 25 MB.");
      return;
    }
    const generation = ++uploadGeneration.current;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!mounted.current || generation !== uploadGeneration.current) {
        URL.revokeObjectURL(url);
        return;
      }
      if (uploadUrl.current) URL.revokeObjectURL(uploadUrl.current);
      uploadUrl.current = url;
      setReference(url);
      setLocked(false);
      setVisible(true);
      setFlipped(false);
      setError("");
    } catch {
      URL.revokeObjectURL(url);
      if (mounted.current && generation === uploadGeneration.current)
        setError("Không đọc được ảnh này. Hãy thử JPEG, PNG hoặc WebP.");
    }
  }
  function clearCapture() {
    if (captureUrl.current) URL.revokeObjectURL(captureUrl.current);
    captureUrl.current = null;
    setCapture(null);
    setSaved(false);
    setSaveUncertain(false);
    setExported(false);
  }
  function restart() {
    if (savingRef.current || (unsavedCapture && !confirm("Bạn chưa lưu ảnh. Chụp lại?"))) return;
    cancelTimer();
    clearCapture();
    setError("");
    generation.current++;
    void camera.start(camera.facing);
  }
  async function take() {
    if (takingRef.current || camera.status !== "ready" || !videoRef.current)
      return;
    const attempt = ++generation.current;
    takingRef.current = true;
    setTaking(true);
    setError("");
    try {
      // Read the current orientation at shutter time (including delayed
      // shutter after rotation), not the render that started the timer.
      const crop = photoCrop(videoRef.current.videoWidth, videoRef.current.videoHeight, isLandscape());
      const { size } = crop;
      const blob = await captureFrame(videoRef.current, format, camera.mirrored, crop);
      if (!mounted.current || attempt !== generation.current) return;
      clearCapture();
      const url = URL.createObjectURL(blob);
      captureUrl.current = url;
      setCapture({ id: crypto.randomUUID(), blob, url, size });
      camera.stop();
    } catch (e) {
      if (mounted.current && attempt === generation.current)
        setError(e instanceof Error ? e.message : "Không thể chụp ảnh.");
    } finally {
      takingRef.current = false;
      if (mounted.current) setTaking(false);
    }
  }
  function shutter() {
    if (timerHandle.current) {
      cancelTimer();
      return;
    }
    if (camera.status !== "ready" || takingRef.current) return;
    if (timer === 0) {
      void take();
      return;
    }
    const deadline = performance.now() + timer * 1000;
    setCountdown(timer);
    timerHandle.current = setInterval(() => {
      const remaining = countdownRemaining(deadline, performance.now());
      setCountdown(remaining);
      if (remaining === 0) {
        cancelTimer();
        void take();
      }
    }, 100);
  }
  async function save() {
    if (!capture || savingRef.current || saved) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      if (saveUncertain) {
        const present = await verifyTripPhoto(tripId, userId, capture.id, capture.blob);
        if (!mounted.current) return;
        setSaveUncertain(false);
        if (present) setSaved(true);
        else
          setError("Chưa thấy ảnh trong album. Bạn có thể tải ảnh về hoặc thử Lưu album lại với cùng mã ảnh.");
      } else {
        await saveTripPhoto(tripId, userId, capture.id, capture.blob);
        if (mounted.current) setSaved(true);
      }
    } catch (e) {
      if (mounted.current) {
        if (e instanceof AlbumWriteUncertainError) setSaveUncertain(true);
        setError(e instanceof Error ? e.message : "Không thể lưu ảnh.");
      }
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  }
  // Protect both navigation links and hard page reload/close while an upload or
  // unsaved captured frame is at risk. Do not trap the browser history stack.
  function leaveCamera(e: MouseEvent<HTMLAnchorElement>) {
    if (savingRef.current || (unsavedCapture && !confirm("Bạn chưa lưu ảnh. Đóng camera?"))) {
      e.preventDefault();
      return;
    }
    cancelTimer();
    camera.stop();
  }
  useEffect(() => {
    if (!unsavedCapture && !saving) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Required by older browsers; browser supplies its own warning text.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [unsavedCapture, saving]);
  const filename = capture ? photoFilename(capture.id, capture.blob.type) : "";
  const shareFile = capture ? fileForShare(capture.blob, filename) : null;
  const shareable = Boolean(shareFile && canSharePhoto(shareFile));
  const label = locked ? "Mở khóa dáng mẫu" : "Khóa dáng mẫu";
  return (
    <main
      className={`pose-screen ${styles.screen}${focusActive ? " " + styles.focused : ""}`}
      data-focus-mode={focusActive}
      onKeyDown={(event) => {
        if (event.key === "Escape" && focusActive) {
          event.preventDefault();
          setFocused(false);
        }
      }}
    >
      <header className="pose-header">
        <Link
          href={albumPath}
          aria-label="Đóng camera"
          className="pose-icon"
          onClick={leaveCamera}
        >
          <X />
        </Link>
        <div className={styles.headerTitle}>
          <strong>Pose Overlay</strong>
          <small>
            {tripName} ·{" "}
            {camera.facing === "environment" ? "Camera sau" : "Camera trước"}
          </small>
        </div>
        <div className={styles.headerActions}>
          {!capture && (
            <>
              <button
                type="button"
                className="pose-icon"
                aria-label="Lưới căn ảnh 3 × 3"
                title="Bật / tắt lưới căn ảnh"
                aria-pressed={grid}
                onClick={() => setGrid((value) => !value)}
              >
                <Grid3X3 />
              </button>
              <button
                type="button"
                className="pose-icon"
                aria-label="Chế độ tập trung"
                title={focusActive ? "Hiện công cụ" : "Ẩn công cụ để mở rộng camera"}
                aria-pressed={focusActive}
                onClick={() => setFocused((value) => !value)}
              >
                {focusActive ? <Minimize /> : <Maximize />}
              </button>
            </>
          )}
          <button
            className="pose-icon"
            title="Chuyển camera"
            aria-label="Chuyển camera"
            disabled={
              Boolean(capture) || camera.status === "requesting" || taking
            }
            onClick={() => {
              cancelTimer();
              setError("");
              generation.current++;
              void camera.start(
                camera.facing === "environment" ? "user" : "environment",
              );
            }}
          >
            <SwitchCamera />
          </button>
        </div>
      </header>
      <PoseStage
        videoRef={videoRef}
        control={controls}
        reference={reference}
        opacity={opacity}
        locked={locked}
        flipped={flipped}
        visible={visible && camera.status === "ready"}
        mirrored={camera.mirrored}
        grid={grid && camera.status === "ready"}
        frameAspect={frameAspect}
        preview={capture?.url ?? null}
        updateSize={camera.updateSize}
      >
        {!capture && camera.status !== "ready" && (
          <div className="pose-camera-prompt">
            <Camera size={36} />
            <h2>
              {camera.status === "requesting"
                ? "Đang mở camera…"
                : camera.status === "error"
                  ? "Không thể mở camera"
                  : "Sẵn sàng chụp ảnh"}
            </h2>
            <p>
              {camera.error ||
                "ViVu chỉ truy cập camera sau khi bạn cho phép. Không ghi âm."}
            </p>
            {camera.status === "requesting" ? (
              <button onClick={stopCamera}>Hủy mở camera</button>
            ) : (
              <button onClick={() => {
                setError("");
                void camera.start(camera.facing);
              }}>
                Bật camera
              </button>
            )}
          </div>
        )}
        {countdown > 0 && (
          <div
            className="pose-count"
            aria-live="polite"
            data-testid="countdown"
          >
            {countdown}
          </div>
        )}
        {taking && (
          <div className="pose-camera-prompt" role="status">
            Đang xử lý ảnh…
          </div>
        )}
        {capture && (
          <span className="pose-clean-badge">Ảnh sạch · không có lớp phủ</span>
        )}
        {!focusActive && !capture && camera.status === "ready" && photoSize && (
          <span className="pose-resolution">
            {photoSize.width} × {photoSize.height}
          </span>
        )}
      </PoseStage>
      <div className={"pose-controls" + (!capture && !focusActive ? " " + photoStyles.controls : "")}>
        {error && (
          <p role="alert" className="pose-error">
            {error}
          </p>
        )}
        {capture ? (
          <div className="pose-preview-controls">
            <p>
              Ảnh không chứa dáng mẫu.{" "}
              {saved
                ? "Đã lưu vào album."
                : saveUncertain
                  ? "Chưa xác nhận ảnh đã vào album. Bạn có thể tải bản sao về máy."
                  : db
                    ? "Chỉ chia sẻ ảnh với thành viên khi bạn bấm Lưu album."
                    : "Album lưu ảnh trên thiết bị này."}
            </p>
            <div className="pose-actions">
              <button
                onClick={() => {
                  downloadPhoto(capture.blob, filename);
                  setExported(true);
                }}
              >
                <Download />
                Tải ảnh
              </button>
              {shareable && shareFile && (
                <button
                  onClick={() =>
                    void navigator
                      .share({ files: [shareFile], title: "Ảnh ViVu" })
                      .then(() => setExported(true))
                      .catch((e) => {
                        if (e?.name !== "AbortError")
                          setError("Không thể chia sẻ ảnh, hãy tải về.");
                      })
                  }
                >
                  <Share2 />
                  Chia sẻ
                </button>
              )}
              <button disabled={saving || saved} onClick={() => void save()}>
                <Save />
                {saved
                  ? "Đã lưu"
                  : saving
                    ? saveUncertain ? "Đang kiểm tra…" : "Đang lưu…"
                    : saveUncertain ? "Kiểm tra đã lưu" : "Lưu album"}
              </button>
              <button className="light" disabled={saving} onClick={restart}>
                Chụp lại
              </button>
            </div>
            <Link
              className="pose-album-link"
              href={albumPath}
              onClick={leaveCamera}
              aria-disabled={saving}
            >
              Xem album chuyến đi
            </Link>
          </div>
        ) : (
          <>
            <div className={styles.advanced + " " + photoStyles.advanced}>
              <div hidden={focusActive}>
                <PosePhotoGallery reference={reference} select={selectPose} upload={(file) => void chooseFile(file)} />
              </div>
              <div className={"pose-opacity " + styles.opacity}>
                <label htmlFor="pose-opacity">Độ mờ {opacity}%</label>
                <input
                  id="pose-opacity"
                  type="range"
                  min={10}
                  max={90}
                  step={1}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                />
              </div>
              <div className="pose-tools" hidden={focusActive}>
                <button
                  className="pose-icon"
                  aria-label={label}
                  title={label}
                  aria-pressed={locked}
                  onClick={() => setLocked((v) => !v)}
                >
                  {locked ? <Lock /> : <Unlock />}
                </button>
                <button
                  className="pose-icon"
                  aria-label="Lật ngang dáng mẫu"
                  title="Lật ngang"
                  aria-pressed={flipped}
                  onClick={() => setFlipped((v) => !v)}
                >
                  <FlipHorizontal />
                </button>
                <button
                  className="pose-icon"
                  aria-label={visible ? "Ẩn dáng mẫu" : "Hiện dáng mẫu"}
                  title="Ẩn/hiện dáng mẫu"
                  aria-pressed={!visible}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <Eye /> : <EyeOff />}
                </button>
                <button
                  className="pose-icon"
                  aria-label="Thu nhỏ dáng mẫu"
                  title="Thu nhỏ"
                  disabled={locked}
                  onClick={() => controls.current?.zoom(-0.15)}
                >
                  <ZoomOut />
                </button>
                <button
                  className="pose-icon"
                  aria-label="Phóng to dáng mẫu"
                  title="Phóng to"
                  disabled={locked}
                  onClick={() => controls.current?.zoom(0.15)}
                >
                  <ZoomIn />
                </button>
                <button
                  className="pose-icon"
                  aria-label="Xoay dáng mẫu"
                  title="Xoay 15 độ"
                  disabled={locked}
                  onClick={() => controls.current?.rotate(15)}
                >
                  <RotateCw />
                </button>
                <button
                  className="pose-reset"
                  onClick={() => {
                    controls.current?.reset();
                    setLocked(false);
                  }}
                >
                  Reset
                </button>
              </div>
            </div>
            <div className="pose-shutter-row">
              <label className="pose-setting">
                <Timer />
                <span>Hẹn giờ</span>
                <select
                  aria-label="Hẹn giờ"
                  value={timer}
                  disabled={countdown > 0}
                  onChange={(e) => setTimer(Number(e.target.value))}
                >
                  <option value={0}>Tắt</option>
                  <option value={3}>3s</option>
                  <option value={5}>5s</option>
                  <option value={10}>10s</option>
                </select>
              </label>
              <button
                className="pose-shutter"
                aria-label={countdown > 0 ? "Hủy hẹn giờ" : "Chụp ảnh"}
                disabled={camera.status !== "ready" || taking}
                onClick={shutter}
              >
                {countdown > 0 ? <X /> : <Camera />}
              </button>
              <label className="pose-setting" hidden={focusActive}>
                <span>Định dạng</span>
                <select
                  aria-label="Định dạng ảnh"
                  value={format}
                  disabled={countdown > 0}
                  onChange={(e) => setFormat(e.target.value as PhotoFormat)}
                >
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/png">PNG</option>
                </select>
              </label>
            </div>
            <p className="pose-hint" hidden={focusActive}>
              Kéo 1 ngón để di chuyển · 2 ngón để phóng to và xoay. Bật chế độ tập trung để mở rộng khung camera.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
