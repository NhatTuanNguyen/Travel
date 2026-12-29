import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { posePhotos, initialPosePhoto } from "../app/lib/pose/pose-photos.ts";

test("all real-reference images are optimized local WebPs with traceable licenses", async () => {
  assert.equal(posePhotos.length, 8);
  assert.equal(posePhotos.filter((p) => p.subjects === 1).length, 6);
  assert.equal(posePhotos.filter((p) => p.subjects === 2).length, 2);
  assert.deepEqual((await readdir(new URL("../public/poses/photos/", import.meta.url))).sort(),
    posePhotos.flatMap((p) => [p.src, p.thumb].map((path) => path.split("/").at(-1))).sort());
  assert.equal(new Set(posePhotos.map((p) => p.id)).size, posePhotos.length);
  let thumbnailBytes = 0;
  let portrait = 0, landscape = 0;
  // Pillow writes lossy VP8 WebPs. Walk RIFF chunks so metadata cannot
  // shift the frame-header assumption.
  function dimensions(bytes) {
    for (let o = 12; o + 8 <= bytes.length;) {
      const id = bytes.toString("ascii", o, o + 4);
      const size = bytes.readUInt32LE(o + 4);
      if (id === "VP8 ") {
        assert.equal(bytes.subarray(o + 11, o + 14).toString("hex"), "9d012a");
        return [bytes.readUInt16LE(o + 14) & 0x3fff, bytes.readUInt16LE(o + 16) & 0x3fff];
      }
      o += 8 + size + (size % 2);
    }
    assert.fail("WebP frame header missing");
  }
  for (const p of posePhotos) {
    assert.match(p.source, /^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|www\.pexels\.com\/photo\/)/);
    assert.ok(p.author && p.title && p.alt);
    if (p.license.url === "https://www.pexels.com/license/")
      assert.match(p.source, /^https:\/\/www\.pexels\.com\/photo\//);
    else
      assert.match(p.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    assert.equal(p.cropped, true);
    assert.ok(["https://www.pexels.com/license/",
      "https://creativecommons.org/publicdomain/zero/1.0/"].includes(p.license.url));
    let referenceRatio;
    for (const path of [p.src, p.thumb]) {
      assert.match(path, /^\/poses\/photos\/[a-z-]+\.webp$/);
      const bytes = await readFile(new URL("../public" + path, import.meta.url));
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
      assert.ok(bytes.length < 110_000);
      const [w, h] = dimensions(bytes);
      assert.ok(w * 4 === h * 3 || w * 3 === h * 4, "must be exact 3:4 / 4:3");
      if (path === p.thumb) {
        thumbnailBytes += bytes.length;
        assert.equal(w / h, referenceRatio);
        assert.ok(w <= 168 && h <= 210);
      } else {
        referenceRatio = w / h;
        if (w < h) portrait++; else landscape++;
        assert.ok(w <= 1080 && h <= 1080);
      }
    }
  }
  assert.ok(thumbnailBytes < 40_000);
  assert.ok(portrait > 0 && landscape > 0);
});
test("the destination hint always resolves to an actual photo, never an old vector", () => {
  for (const hint of ["/poses/cafe.svg", "/poses/beach.svg", "/poses/street.svg", "", "/other"]) {
    assert.ok(posePhotos.some((p) => p.src === initialPosePhoto(hint)));
    assert.ok(initialPosePhoto(hint).endsWith(".webp"));
  }
  assert.notEqual(initialPosePhoto("/poses/cafe.svg"), initialPosePhoto("/poses/beach.svg"));
});
