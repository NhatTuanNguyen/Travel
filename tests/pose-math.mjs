import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialPose,
  movePose,
  moveFramePose,
  poseTransformCss,
  fitFrame,
  referenceCover,
  captureSize,
  photoCrop,
  photoAspect,
  countdownRemaining,
  recommendedPose,
} from "../app/lib/pose/pose-math.ts";
test("one finger translates and pointer-count changes do not jump", () => {
  const pose = movePose(initialPose, [{ x: 5, y: 6 }], [{ x: 35, y: 16 }], {
    x: 0,
    y: 0,
  });
  assert.deepEqual(pose, { x: 30, y: 10, scale: 1, rotation: 0 });
  assert.equal(
    movePose(
      pose,
      [{ x: 1, y: 2 }],
      [
        { x: 3, y: 4 },
        { x: 8, y: 9 },
      ],
      { x: 0, y: 0 },
    ),
    pose,
  );
});
test("pose offsets stay proportional when the fitted video frame changes size", () => {
  const frame = { x: 10, y: 40, width: 200, height: 400 };
  const pose = moveFramePose(initialPose, [{ x: 20, y: 60 }], [{ x: 40, y: 100 }], frame);
  assert.equal(pose.x, 0.1);
  assert.equal(pose.y, 0.1);
  assert.match(poseTransformCss(pose), /translate3d\(10%,10%,0\)/);
  // Pinch around the actual image-frame center, not the surrounding stage.
  const zoomed = moveFramePose(pose,
    [{ x: 100, y: 240 }, { x: 120, y: 240 }],
    [{ x: 90, y: 240 }, { x: 130, y: 240 }], frame);
  assert.equal(zoomed.x, 0.2);
  assert.equal(zoomed.y, 0.2);
  assert.equal(zoomed.scale, 2);
});
test("pinch keeps the center under fingers and rotates smoothly", () => {
  const pose = movePose(
    initialPose,
    [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ],
    [
      { x: 0, y: -20 },
      { x: 0, y: 20 },
    ],
    { x: 0, y: 0 },
  );
  assert.equal(pose.scale, 2);
  assert.equal(pose.rotation, 90);
  assert.equal(pose.x, 0);
  assert.equal(pose.y, 0);
  assert.match(
    poseTransformCss(pose),
    /translate3d.*rotate\(90deg\).*scale\(2\)/,
  );
  const offset = movePose(
    initialPose,
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ],
    { x: 20, y: 0 },
  );
  assert.equal(offset.x, 20);
  assert.equal(offset.scale, 2);
});
test("pinch scale limits, fitted stage aspect and capture dimensions", () => {
  const big = movePose(
    initialPose,
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ],
    { x: 0, y: 0 },
  );
  assert.equal(big.scale, 5);
  assert.deepEqual(fitFrame(300, 600, 0.75), { width: 300, height: 400 });
  assert.deepEqual(captureSize(3840, 2160), { width: 3840, height: 2160 });
  const capped = captureSize(8192, 8192);
  assert.ok(capped.width * capped.height <= 16_000_000);
  assert.throws(() => captureSize(0, 0));
});
test("countdown uses a monotonic deadline and cannot go negative", () => {
  assert.equal(countdownRemaining(5000, 2001), 3);
  assert.equal(countdownRemaining(5000, 5001), 0);
});

test("destination suggestions remain local and all four poses can be chosen", () => {
  assert.match(recommendedPose("Đà Lạt"), /cafe/);
  assert.match(recommendedPose("Vũng Tàu"), /beach/);
  assert.match(recommendedPose("Hội An"), /street/);
});

test("pose recommendations use whole destination terms and respect Vietnamese accents", () => {
  for (const place of [
    "Điện Biên",
    "Dien Bien",
    "Biên Hòa",
    "Bien Hoa",
    "Biên giới",
    "Da Latson",
  ])
    assert.match(recommendedPose(place), /street/, place);
  for (const place of ["Biển", "bai-bien", "Nha Trang", "Nha Trang / Đà Lạt"])
    assert.match(recommendedPose(place), /beach/, place);
  assert.match(recommendedPose("Quán cà phê"), /cafe/);
});

test("reference cover matches the video frame without distorting or clipping the source before gestures", () => {
  assert.deepEqual(referenceCover(0.75, 0.75), { width: 100, height: 100, minScale: 0.25 });
  assert.deepEqual(referenceCover(2, 1), { width: 100, height: 200, minScale: 0.25 });
  assert.deepEqual(referenceCover(0.5, 2), { width: 400, height: 100, minScale: 0.25 });
  const panorama = referenceCover(0.75, 8);
  assert.ok(panorama.width > 1000);
  assert.ok(panorama.minScale < 0.1);
  assert.ok(panorama.width * panorama.minScale <= 100 + 1e-10);
  const zoomedOut = moveFramePose(initialPose,
    [{ x: -100, y: 0 }, { x: 100, y: 0 }],
    [{ x: -4, y: 0 }, { x: 4, y: 0 }],
    { x: -100, y: -100, width: 200, height: 200 }, panorama.minScale);
  assert.equal(zoomedOut.scale, panorama.minScale);
  assert.deepEqual(referenceCover(0, 1), { width: 100, height: 100, minScale: 0.25 });
});

test("standard iPhone photo composition uses a centered 3:4 or 4:3 crop without upscale", () => {
  assert.equal(photoAspect(false), 0.75);
  assert.equal(photoAspect(true), 4 / 3);
  assert.deepEqual(photoCrop(3840, 2160, false), {
    x: 1110, y: 0, sourceWidth: 1620, sourceHeight: 2160, size: { width: 1620, height: 2160 },
  });
  assert.deepEqual(photoCrop(480, 640, false), {
    x: 0, y: 0, sourceWidth: 480, sourceHeight: 640, size: { width: 480, height: 640 },
  });
  assert.deepEqual(photoCrop(480, 640, true), {
    x: 0, y: 140, sourceWidth: 480, sourceHeight: 360, size: { width: 480, height: 360 },
  });
  const odd = photoCrop(1921, 1081, false);
  assert.equal(odd.size.width / odd.size.height, .75);
  assert.ok(odd.size.width <= odd.sourceWidth && odd.size.height <= odd.sourceHeight);
  const large = photoCrop(10000, 10000, true);
  assert.ok(large.size.width * large.size.height <= 16_000_000);
  assert.equal(large.size.width / large.size.height, 4 / 3);
  assert.throws(() => photoCrop(0, 0, false));
});
