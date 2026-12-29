import { TravelLink as Link } from "../components/TravelLink";
import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Download,
  Trash2,
  Image as ImageIcon,
  X,
  RefreshCw,
} from "lucide-react";
import {
  AlbumAccessError,
  AlbumWriteUncertainError,
  canSharePhoto,
  deleteTripPhoto,
  downloadPhoto,
  fileForShare,
  listTripPhotos,
  loadTripPhoto,
  loadThumbnail,
  photoFilename,
  type AlbumPhoto,
} from "../lib/pose/album";
import { db } from "../lib/supabase/browser";

function PhotoCard({
  photo,
  revision,
  canDelete,
  deleteDisabled,
  remove,
  open,
}: {
  photo: AlbumPhoto;
  revision: number;
  canDelete: boolean;
  deleteDisabled: boolean;
  remove: () => Promise<void>;
  open: () => void;
}) {
  const card = useRef<HTMLElement>(null),
    thumbnailUrl = useRef(""),
    [url, setUrl] = useState(""),
    [failure, setFailure] = useState<{ revision: number; message: string } | null>(null),
    [attempt, setAttempt] = useState(0);
  const error = failure?.revision === revision ? failure.message : "";
  // Photos have immutable paths. Preserve successfully decoded thumbnails
  // across list refreshes, but release them when the card/account/trip leaves.
  useEffect(() => () => {
    if (thumbnailUrl.current) URL.revokeObjectURL(thumbnailUrl.current);
    thumbnailUrl.current = "";
  }, []);
  useEffect(() => {
    if (thumbnailUrl.current) return;
    const abort = new AbortController();
    let started = false;
    const load = async () => {
      if (started) return;
      started = true;
      try {
        const thumbnail = await loadThumbnail(photo, abort.signal);
        if (abort.signal.aborted) return;
        thumbnailUrl.current = URL.createObjectURL(thumbnail);
        setUrl(thumbnailUrl.current);
        setFailure(null);
      } catch (e) {
        if (!abort.signal.aborted)
          setFailure({ revision, message: e instanceof Error ? e.message : "Không tải được ảnh." });
      }
    };
    const el = card.current;
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                observer?.disconnect();
                void load();
              }
            },
            { rootMargin: "80px" },
          );
    if (observer && el) observer.observe(el);
    else void load();
    return () => {
      abort.abort();
      observer?.disconnect();
    };
  }, [photo, attempt, revision]);
  return (
    <article className="album-card" ref={card}>
      <button className="album-thumbnail" aria-label="Xem ảnh" onClick={open}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Ảnh trong album chuyến đi" loading="lazy" />
        ) : (
          <span className="album-placeholder" aria-live="polite">
            <ImageIcon />
            {error || "Đang tải ảnh…"}
          </span>
        )}
      </button>
      <div className="album-card-footer">
        <small>
          {photo.createdAt
            ? new Date(photo.createdAt).toLocaleDateString("vi-VN")
            : "Ảnh chuyến đi"}
        </small>
        {canDelete && (
          <button
            className="light album-delete"
            disabled={deleteDisabled}
            aria-label="Xóa ảnh"
            onClick={() => {
              if (!confirm("Xóa ảnh này khỏi album?")) return;
              void remove();
            }}
          >
            <Trash2 />
          </button>
        )}
      </div>
      {error && (
        <div className="album-card-actions">
          <button className="light" aria-label="Thử tải lại ảnh thu nhỏ" onClick={() => {
            setFailure(null);
            setAttempt((value) => value + 1);
          }}>
            <RefreshCw /> Thử lại
          </button>
        </div>
      )}
    </article>
  );
}
function PhotoPreview({
  photo,
  close,
}: {
  photo: AlbumPhoto;
  close: () => void;
}) {
  const [blob, setBlob] = useState<Blob | null>(null),
    [url, setUrl] = useState(""),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const prior =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButton.current?.focus();
    return () => {
      if (prior?.isConnected) prior.focus();
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    let objectUrl = "";
    loadTripPhoto(photo, abort.signal)
      .then((image) => {
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(image);
        setBlob(image);
        setUrl(objectUrl);
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : "Không tải được ảnh.");
      });
    return () => {
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo, attempt]);
  const filename = blob ? photoFilename(photo.id, blob.type) : "";
  const file = blob ? fileForShare(blob, filename) : null;
  return (
    <div
      className="overlay album-preview-overlay"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
        if (e.key === "Tab") {
          const buttons = [
            ...(dialog.current?.querySelectorAll<HTMLButtonElement>(
              "button:not([disabled])",
            ) ?? []),
          ];
          const first = buttons[0],
            last = buttons[buttons.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <section
        className="album-preview"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Ảnh chuyến đi"
      >
        <button
          className="light"
          ref={closeButton}
          aria-label="Đóng xem ảnh"
          onClick={close}
        >
          <X />
        </button>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Ảnh gốc chuyến đi" />
        ) : !error ? (
          <p role="status">Đang tải ảnh gốc…</p>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {!url && error && (
          <button
            className="light"
            onClick={() => {
              closeButton.current?.focus();
              setError("");
              setAttempt((value) => value + 1);
            }}
          >
            Thử lại
          </button>
        )}
        <div className="album-card-actions">
          <button
            disabled={!blob}
            onClick={() => blob && downloadPhoto(blob, filename)}
          >
            <Download />
            Tải ảnh gốc
          </button>
          {file && canSharePhoto(file) && (
            <button
              className="light"
              onClick={() =>
                void navigator.share({ files: [file] }).catch((e) => {
                  if (e?.name !== "AbortError")
                    setError("Không thể chia sẻ ảnh.");
                })
              }
            >
              Chia sẻ
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
export function Album({
  tripId,
  userId,
  owner,
}: {
  tripId: string;
  userId: string;
  owner: boolean;
}) {
  const [photos, setPhotos] = useState<AlbumPhoto[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(false),
    [refresh, setRefresh] = useState(0),
    [revision, setRevision] = useState(0),
    [retryMore, setRetryMore] = useState(false),
    [deleting, setDeleting] = useState(false),
    [reconcileRequired, setReconcileRequired] = useState(false),
    [preview, setPreview] = useState<AlbumPhoto | null>(null);
  const nextOffset = useRef(0),
    mounted = useRef(true),
    request = useRef(false),
    deletePending = useRef(false),
    listGeneration = useRef(0);
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    listGeneration.current++;
    listTripPhotos(tripId)
      .then((result) => {
        if (cancelled) return;
        nextOffset.current = 12;
        setPhotos(result.photos);
        setMore(result.more);
        setRevision((value) => value + 1);
        setReconcileRequired(false);
        setRetryMore(false);
        setError("");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof AlbumAccessError) {
          // A definite permission rejection is not a transient outage.
          // Remove previously read photos and revoke their object URLs.
          setPhotos([]);
          setPreview(null);
          setMore(false);
          setRetryMore(false);
          nextOffset.current = 0;
        }
        setError(e instanceof Error ? e.message : "Không thể tải album.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      mounted.current = false;
    };
  }, [tripId, refresh]);
  async function loadMore() {
    if (request.current || deletePending.current || loading || reconcileRequired ||
        (error && !retryMore)) return;
    const generation = listGeneration.current;
    request.current = true;
    setError("");
    setLoading(true);
    try {
      const result = await listTripPhotos(tripId, nextOffset.current);
      if (!mounted.current || generation !== listGeneration.current) return;
      nextOffset.current += 12;
      setPhotos((old) => [
        ...old,
        ...result.photos.filter((p) => !old.some((o) => o.path === p.path)),
      ]);
      setMore(result.more);
      setRetryMore(false);
      setError("");
    } catch (e) {
      if (mounted.current && generation === listGeneration.current) {
        if (e instanceof AlbumAccessError) {
          setPhotos([]);
          setPreview(null);
          setMore(false);
          setRetryMore(false);
          nextOffset.current = 0;
        } else {
          setRetryMore(true);
        }
        setError(e instanceof Error ? e.message : "Không thể tải thêm ảnh.");
      }
    } finally {
      request.current = false;
      if (mounted.current && generation === listGeneration.current)
        setLoading(false);
    }
  }
  function reload() {
    setPreview(null);
    setError("");
    setRetryMore(false);
    setLoading(true);
    setRefresh((v) => v + 1);
  }
  async function removePhoto(photo: AlbumPhoto) {
    if (deletePending.current || loading || reconcileRequired || error) return;
    deletePending.current = true;
    setDeleting(true);
    try {
      await deleteTripPhoto(photo);
      if (!mounted.current) return;
      // The exact delete was acknowledged. Keep the remaining confirmed
      // cards visible while refreshing page boundaries.
      setPhotos((old) => old.filter((p) => p.path !== photo.path));
      reload();
    } catch (e) {
      if (mounted.current) {
        if (e instanceof AlbumWriteUncertainError) setReconcileRequired(true);
        setError(e instanceof Error ? e.message : "Không thể xóa ảnh.");
        setRetryMore(false);
      }
    } finally {
      deletePending.current = false;
      if (mounted.current) setDeleting(false);
    }
  }
  return (
    <section className="album-panel">
      <div className="album-intro">
        <p>
          {db
            ? "Album riêng của chuyến đi. Chỉ thành viên đang tham gia mới xem được ảnh."
            : "Album demo lưu trên thiết bị này."}
        </p>
        <div className="album-toolbar">
          <Link
            className="button"
            href={"/trips/" + encodeURIComponent(tripId) + "/pose"}
          >
            <Camera />
            Mở camera Pose Overlay
          </Link>
          <button
            className="light album-refresh"
            aria-label="Làm mới album"
            title="Làm mới album"
            disabled={loading || deleting}
            onClick={reload}
          >
            <RefreshCw />
            <span>Làm mới album</span>
          </button>
        </div>
      </div>
      {error && (
        <div role="alert">
          <p>{error}</p>
          {photos.length > 0 && <p>Ảnh đã tải trước đó vẫn được giữ lại.</p>}
          <button
            className="light"
            disabled={loading || deleting}
            onClick={retryMore ? () => void loadMore() : reload}
          >
            Thử lại
          </button>
        </div>
      )}
      {loading && !photos.length ? (
        <p className="feature-loading" role="status" aria-busy="true">
          Đang tải album…
        </p>
      ) : loading ? (
        <p role="status" aria-busy="true">Đang làm mới album…</p>
      ) : !photos.length && !error ? (
        <div className="album-empty">
          <ImageIcon size={40} />
          <h2>Chưa có ảnh</h2>
          <p>Chụp ảnh đầu tiên cùng dáng mẫu của ViVu.</p>
        </div>
      ) : null}
      <div className="album-grid">
        {photos.map((photo) => (
          <PhotoCard
            key={photo.path}
            photo={photo}
            revision={revision}
            canDelete={!db || owner || photo.ownerId === userId}
            deleteDisabled={loading || deleting || reconcileRequired || Boolean(error)}
            open={() => setPreview(photo)}
            remove={() => removePhoto(photo)}
          />
        ))}
      </div>
      {more && (
        <button
          className="light"
          onClick={() => void loadMore()}
          disabled={loading || deleting || reconcileRequired || Boolean(error && !retryMore)}
        >
          Tải thêm ảnh
        </button>
      )}
      {preview && (
        <PhotoPreview photo={preview} close={() => setPreview(null)} />
      )}
    </section>
  );
}
