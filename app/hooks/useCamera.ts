import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  cameraErrorMessage,
  openCamera,
  stopMediaStream,
  type CameraFacing,
} from "../lib/pose/camera";
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>) {
  const streamRef = useRef<MediaStream | null>(null),
    generation = useRef(0),
    mounted = useRef(true);
  const [status, setStatus] = useState<
    "idle" | "requesting" | "ready" | "error"
  >("idle");
  const [facing, setFacing] = useState<CameraFacing>("environment");
  const [mirrored, setMirrored] = useState(false);
  const [error, setError] = useState("");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const release = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, [videoRef]);
  const stop = useCallback(() => {
    generation.current++;
    release();
    if (mounted.current) {
      setStatus("idle");
      setSize({ width: 0, height: 0 });
    }
  }, [release]);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      invalidate();
      release();
    };
  }, [release, invalidate]);
  const updateSize = useCallback(() => {
    const video = videoRef.current;
    if (video?.videoWidth && video.videoHeight)
      setSize({ width: video.videoWidth, height: video.videoHeight });
  }, [videoRef]);
  const start = useCallback(
    async (mode: CameraFacing) => {
      const attempt = ++generation.current;
      release();
      setFacing(mode);
      setError("");
      setSize({ width: 0, height: 0 });
      setStatus("requesting");
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(
          "Camera yêu cầu HTTPS (hoặc localhost). Hãy mở ViVu bằng Safari/Chrome trên địa chỉ HTTPS.",
        );
        setStatus("error");
        return;
      }
      try {
        const stream = await openCamera(mode, navigator.mediaDevices, (acquired) => {
          if (!mounted.current || generation.current !== attempt) {
            stopMediaStream(acquired);
            throw new DOMException("Canceled", "AbortError");
          }
          streamRef.current = acquired;
          const track = acquired.getVideoTracks()[0];
          if (!track || track.readyState === "ended")
            throw Error("Camera đã bị ngắt.");
          track.onended = () => {
            if (generation.current !== attempt || !mounted.current) return;
            // A camera can end while constraints or play() are pending.
            generation.current++;
            release();
            setSize({ width: 0, height: 0 });
            setStatus("error");
            setError("Camera đã bị ngắt. Hãy bật lại.");
          };
        }, () => mounted.current && generation.current === attempt);
        if (!mounted.current || generation.current !== attempt) return;
        const video = videoRef.current;
        if (!video) throw Error("Camera đã đóng.");
        const track = stream.getVideoTracks()[0];
        const actualFacing = track?.getSettings().facingMode;
        if (actualFacing === "user" || actualFacing === "environment")
          setFacing(actualFacing);
        setMirrored((actualFacing ?? mode) === "user");
        video.srcObject = stream;
        await video.play();
        if (!mounted.current || generation.current !== attempt) return;
        updateSize();
        setStatus("ready");
      } catch (e) {
        if (!mounted.current || generation.current !== attempt) return;
        release();
        setStatus("error");
        setError(cameraErrorMessage(e));
      }
    },
    [release, updateSize, videoRef],
  );
  return { status, facing, mirrored, error, size, start, stop, updateSize };
}
