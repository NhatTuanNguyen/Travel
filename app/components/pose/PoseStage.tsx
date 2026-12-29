import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
  type ReactNode,
} from "react";
import {
  clamp,
  fitFrame,
  initialPose,
  moveFramePose,
  poseTransformCss,
  referenceCover,
  type Point,
  type PoseTransform,
} from "../../lib/pose/pose-math";
import styles from "./PoseCamera.module.css";

export type PoseStageHandle = {
  reset: () => void;
  zoom: (delta: number) => void;
  rotate: (degrees: number) => void;
  nudge: (x: number, y: number) => void;
};
export function PoseStage({
  videoRef,
  control,
  reference,
  opacity,
  locked,
  flipped,
  visible,
  mirrored,
  grid,
  size,
  preview,
  children,
  updateSize,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  control: RefObject<PoseStageHandle | null>;
  reference: string;
  opacity: number;
  locked: boolean;
  flipped: boolean;
  visible: boolean;
  mirrored: boolean;
  grid: boolean;
  size: { width: number; height: number };
  preview: string | null;
  children?: ReactNode;
  updateSize: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null),
    overlay = useRef<HTMLDivElement>(null),
    imageFrame = useRef<HTMLDivElement>(null);
  const gesture = useRef(new Map<number, Point>()),
    transform = useRef<PoseTransform>({ ...initialPose });
  const frame = useRef<number | null>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [loadedReference, setLoadedReference] = useState({ src: "", aspect: 0 });
  const frameAspect = size.width && size.height ? size.width / size.height : 3 / 4;
  const referenceSize = referenceCover(
    frameAspect,
    loadedReference.src === reference ? loadedReference.aspect : 0,
  );
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const resize = () => {
      const width = el.clientWidth, height = el.clientHeight;
      setBounds((old) => old.width === width && old.height === height
        ? old : { width, height });
    };
    resize();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(el);
    else window.addEventListener("resize", resize);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);
  const paint = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (overlay.current)
        overlay.current.style.transform = poseTransformCss(transform.current);
    });
  }, []);
  useImperativeHandle(
    control,
    () => ({
      reset() {
        gesture.current.clear();
        transform.current = { ...initialPose };
        paint();
      },
      zoom(delta) {
        if (!locked) {
          transform.current = {
            ...transform.current,
            scale: clamp(transform.current.scale + delta, referenceSize.minScale, 5),
          };
          paint();
        }
      },
      rotate(degrees) {
        if (!locked) {
          transform.current = {
            ...transform.current,
            rotation: transform.current.rotation + degrees,
          };
          paint();
        }
      },
      nudge(x, y) {
        const rect = imageFrame.current?.getBoundingClientRect();
        if (!locked && rect?.width && rect.height) {
          transform.current = {
            ...transform.current,
            x: transform.current.x + x / rect.width,
            y: transform.current.y + y / rect.height,
          };
          paint();
        }
      },
    }),
    [locked, paint, referenceSize.minScale],
  );
  const cleanupGesture = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    gesture.current.clear();
  }, []);
  useEffect(() => {
    paint();
    return cleanupGesture;
  }, [locked, paint, cleanupGesture]);
  useEffect(() => {
    transform.current = { ...initialPose };
    gesture.current.clear();
    if (overlay.current)
      overlay.current.style.transform = poseTransformCss(transform.current);
  }, [reference]);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (
      locked ||
      !reference ||
      !visible ||
      preview ||
      gesture.current.size >= 2 ||
      (e.target instanceof HTMLElement &&
        e.target.closest("button,a,input,select,label"))
    )
      return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    gesture.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* Pointer may have ended. */
    }
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const points = gesture.current;
    if (locked || !points.has(e.pointerId) || !imageFrame.current) return;
    e.preventDefault();
    const before = [...points.values()];
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = imageFrame.current.getBoundingClientRect();
    transform.current = moveFramePose(
      transform.current,
      before,
      [...points.values()],
      { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      referenceSize.minScale,
    );
    paint();
  };
  const up = (e: PointerEvent<HTMLDivElement>) =>
    gesture.current.delete(e.pointerId);
  const box = fitFrame(
    bounds.width,
    bounds.height,
    frameAspect,
  );
  return (
    <div
      ref={stage}
      className="pose-stage"
      role="region"
      aria-label="Khung căn dáng mẫu"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || locked || preview || !visible) return;
        const delta =
          e.key === "ArrowLeft"
            ? [-8, 0]
            : e.key === "ArrowRight"
              ? [8, 0]
              : e.key === "ArrowUp"
                ? [0, -8]
                : e.key === "ArrowDown"
                  ? [0, 8]
                  : null;
        if (delta) {
          e.preventDefault();
          control.current?.nudge(delta[0], delta[1]);
        } else if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          control.current?.zoom(0.15);
        } else if (e.key === "-") {
          e.preventDefault();
          control.current?.zoom(-0.15);
        }
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      data-testid="pose-stage"
    >
      <div
        ref={imageFrame}
        className="pose-frame"
        style={{ width: box.width || "100%", height: box.height || "100%" }}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          onLoadedMetadata={updateSize}
          onResize={updateSize}
          style={{ transform: mirrored ? "scaleX(-1)" : undefined }}
          aria-label="Hình camera trực tiếp"
        />
        {reference && (
          <div
            ref={overlay}
            data-testid="pose-overlay"
            className="pose-overlay"
            style={{ opacity: visible && !preview ? opacity / 100 : 0 }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={reference}
              src={reference}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const image = e.currentTarget;
                if (image.naturalWidth && image.naturalHeight)
                  setLoadedReference({
                    src: reference,
                    aspect: image.naturalWidth / image.naturalHeight,
                  });
              }}
              style={{
                width: `${referenceSize.width}%`,
                height: `${referenceSize.height}%`,
                visibility: loadedReference.src === reference ? "visible" : "hidden",
                transform: `translate(-50%, -50%) scaleX(${flipped ? -1 : 1})`,
              }}
            />
          </div>
        )}
        {grid && !preview && (
          <div className={styles.grid} aria-hidden="true" data-testid="pose-grid" />
        )}
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="pose-preview"
            src={preview}
            alt="Ảnh chụp sạch"
            data-testid="clean-preview"
          />
        )}
      </div>
      {children}
    </div>
  );
}
