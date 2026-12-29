import { photoCrop } from "./pose-math";
export type CameraFacing = "environment" | "user";
export type PhotoFormat = "image/jpeg" | "image/png";

export function cameraConstraints(
  facing: CameraFacing,
): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 3840 },
      height: { ideal: 2880 },
      aspectRatio: { ideal: 4 / 3 },
      frameRate: { ideal: 30 },
    },
  };
}
export function cameraErrorMessage(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Bạn chưa cấp quyền camera. Mở cài đặt quyền của trình duyệt, cho phép Camera rồi thử lại.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "Không tìm thấy camera trên thiết bị.";
    case "NotReadableError":
    case "TrackStartError":
      return "Camera đang được ứng dụng khác sử dụng hoặc không thể khởi động.";
    case "OverconstrainedError":
      return "Camera không hỗ trợ cấu hình này. Hãy thử camera khác.";
    default:
      return "Không thể mở camera. Kiểm tra quyền và thử lại.";
  }
}
export function stopMediaStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => {
    track.onended = null;
    track.stop();
  });
}
export async function openCamera(
  facing: CameraFacing,
  media: MediaDevices = navigator.mediaDevices,
  acquired?: (stream: MediaStream) => void,
) {
  let stream: MediaStream;
  try {
    stream = await media.getUserMedia(cameraConstraints(facing));
  } catch (error) {
    if (error instanceof Error && error.name === "OverconstrainedError")
      stream = await media.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing } },
      });
    else throw error;
  }
  // Expose the acquired stream before optional asynchronous negotiation so
  // cancellation/backgrounding can release camera hardware immediately.
  acquired?.(stream);
  // Where the browser exposes hardware capabilities, ask for the highest
  // native video resolution. Ideal constraints negotiate a compatible aspect.
  const track = stream.getVideoTracks()[0];
  try {
    const cap = track?.getCapabilities?.(),
      current = track?.getSettings();
    if (
      cap?.width?.max &&
      cap?.height?.max &&
      (cap.width.max > (current?.width ?? 0) ||
        cap.height.max > (current?.height ?? 0))
    )
      await track.applyConstraints({
        width: { ideal: cap.width.max },
        height: { ideal: cap.height.max },
        aspectRatio: { ideal: (current?.width ?? 4) >= (current?.height ?? 3) ? 4 / 3 : 3 / 4 },
      });
  } catch {
    /* Older Safari/devices may not support applying capabilities; keep the working stream. */
  }
  return stream;
}
// Draw only the camera video pixels; never composite the DOM overlay.
// Mirror front-facing capture to match the user's visible selfie preview.
export async function captureFrame(
  video: HTMLVideoElement,
  format: PhotoFormat,
  mirror = false,
  crop = photoCrop(video.videoWidth, video.videoHeight, video.videoWidth >= video.videoHeight),
): Promise<Blob> {
  if (video.readyState < 2) throw Error("Camera chưa sẵn sàng.");
  const { size, x, y, sourceWidth, sourceHeight } = crop;
  const canvas = video.ownerDocument.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Trình duyệt không hỗ trợ xuất ảnh.");
    if (mirror) {
      ctx.translate(size.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, x, y, sourceWidth, sourceHeight, 0, 0, size.width, size.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(Error("Không thể xuất ảnh. Hãy thử độ phân giải khác.")),
        format,
        format === "image/jpeg" ? 0.95 : undefined,
      );
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
