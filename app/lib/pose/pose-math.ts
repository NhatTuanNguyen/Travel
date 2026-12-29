import { destinationTraits } from "../destination.mjs";

export type Point = { x: number; y: number };
export type PoseTransform = {
  x: number;
  y: number;
  scale: number;
  rotation: number;
};
export const initialPose: PoseTransform = { x: 0, y: 0, scale: 1, rotation: 0 };
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));
const midpoint = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
export function movePose(
  current: PoseTransform,
  before: Point[],
  after: Point[],
  center: Point,
  minScale = 0.25,
): PoseTransform {
  if (before.length !== after.length || !before.length || before.length > 2)
    return current;
  if (before.length === 1)
    return {
      ...current,
      x: current.x + after[0].x - before[0].x,
      y: current.y + after[0].y - before[0].y,
    };
  const [a, b] = before,
    [c, d] = after;
  const oldLength = length(a, b),
    newLength = length(c, d);
  if (oldLength < 4 || newLength < 4) return current;
  const scale = clamp((current.scale * newLength) / oldLength, minScale, 5);
  const ratio = scale / current.scale;
  const radians = angle(c, d) - angle(a, b);
  const previous = midpoint(a, b),
    next = midpoint(c, d);
  const dx = center.x + current.x - previous.x,
    dy = center.y + current.y - previous.y;
  return {
    x:
      next.x +
      ratio * (dx * Math.cos(radians) - dy * Math.sin(radians)) -
      center.x,
    y:
      next.y +
      ratio * (dx * Math.sin(radians) + dy * Math.cos(radians)) -
      center.y,
    scale,
    rotation:
      ((((current.rotation + (radians * 180) / Math.PI + 180) % 360) + 360) %
        360) -
      180,
  };
}
// Store offsets as fractions of the actual image frame, not viewport pixels.
// Focus mode and device rotation can resize the frame without changing pose.
export function moveFramePose(
  current: PoseTransform,
  before: Point[],
  after: Point[],
  frame: { x: number; y: number; width: number; height: number },
  minScale = 0.25,
): PoseTransform {
  if (frame.width <= 0 || frame.height <= 0) return current;
  const moved = movePose(
    { ...current, x: current.x * frame.width, y: current.y * frame.height },
    before,
    after,
    { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 },
    minScale,
  );
  return { ...moved, x: moved.x / frame.width, y: moved.y / frame.height };
}
export function poseTransformCss(pose: PoseTransform) {
  return `translate3d(${pose.x * 100}%,${pose.y * 100}%,0) rotate(${pose.rotation}deg) scale(${pose.scale})`;
}
export function fitFrame(width: number, height: number, aspect: number) {
  const w = Math.max(0, Math.min(width, height * aspect));
  return { width: w, height: w / aspect };
}
// Reference geometry is expressed in percentages of the *video frame*.
// Cover without distortion; the outer frame clips only after the user transform,
// so zooming out can reveal image pixels outside the initial crop.
export function referenceCover(frameAspect: number, imageAspect: number) {
  if (!(frameAspect > 0) || !(imageAspect > 0) ||
      !Number.isFinite(frameAspect) || !Number.isFinite(imageAspect))
    return { width: 100, height: 100, minScale: 0.25 };
  const width = Math.max(100, 100 * imageAspect / frameAspect);
  const height = Math.max(100, 100 * frameAspect / imageAspect);
  // Keep the usual zoom range, and allow unusually wide/tall uploads to fit.
  const minScale = Math.min(0.25, 100 / Math.max(width, height));
  return { width, height, minScale };
}
export function photoAspect(landscape: boolean) {
  return landscape ? 4 / 3 : 3 / 4;
}

// Compose a standard 4:3 (landscape) or 3:4 (portrait) photo, even when
// the browser's stream is 16:9. Use exactly the centered cover crop shown
// by the live video; round the output to integer ratio multiples without
// upscaling or exceeding the capture memory budget.
export function photoCrop(width: number, height: number, landscape: boolean, maxPixels = 16_000_000) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    throw Error("Camera chưa sẵn sàng.");
  const w = landscape ? 4 : 3, h = landscape ? 3 : 4;
  const multiplier = Math.min(width / w, height / h);
  const sourceWidth = w * multiplier, sourceHeight = h * multiplier;
  const output = Math.floor(Math.min(multiplier, Math.sqrt(maxPixels / (w * h))));
  if (!(output >= 1)) throw Error("Độ phân giải camera quá nhỏ.");
  return {
    x: (width - sourceWidth) / 2,
    y: (height - sourceHeight) / 2,
    sourceWidth, sourceHeight,
    size: { width: w * output, height: h * output },
  };
}
export function captureSize(
  width: number,
  height: number,
  maxPixels = 16_000_000,
) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw Error("Camera chưa sẵn sàng.");
  const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}
export function countdownRemaining(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function recommendedPose(place: string) {
  const { beach, cafe } = destinationTraits(place);
  if (beach) return "/poses/beach.svg";
  if (cafe) return "/poses/cafe.svg";
  return "/poses/street.svg";
}
