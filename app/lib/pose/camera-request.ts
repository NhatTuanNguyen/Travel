export type CameraFacing = "environment" | "user";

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
export function stopMediaStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => {
    track.onended = null;
    track.stop();
  });
}
// A getUserMedia request itself is not abortable. Guard the fallback and
// release hardware if the requested camera arrives after cancellation.
export async function requestCameraStream(
  facing: CameraFacing,
  media: Pick<MediaDevices, "getUserMedia">,
  isCurrent: () => boolean = () => true,
) {
  const checkCurrent = (stream?: MediaStream) => {
    if (!isCurrent()) {
      stopMediaStream(stream);
      throw new DOMException("Canceled", "AbortError");
    }
  };
  checkCurrent();
  let stream: MediaStream;
  try {
    stream = await media.getUserMedia(cameraConstraints(facing));
  } catch (error) {
    checkCurrent();
    if (error instanceof Error && error.name === "OverconstrainedError") {
      stream = await media.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing } },
      });
    } else throw error;
  }
  checkCurrent(stream);
  return stream;
}
