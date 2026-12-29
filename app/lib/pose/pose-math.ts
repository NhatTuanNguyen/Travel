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
  const scale = clamp((current.scale * newLength) / oldLength, 0.25, 5);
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
): PoseTransform {
  if (frame.width <= 0 || frame.height <= 0) return current;
  const moved = movePose(
    { ...current, x: current.x * frame.width, y: current.y * frame.height },
    before,
    after,
    { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 },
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
  const normalized = place
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
  if (
    /bien|vung tau|nha trang|ha long|phu quoc|mui ne|da nang/.test(normalized)
  )
    return "/poses/beach.svg";
  if (/cafe|ca phe|da lat/.test(normalized)) return "/poses/cafe.svg";
  return "/poses/street.svg";
}
