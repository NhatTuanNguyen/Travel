import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { posePhotos, initialPosePhoto } from "../app/lib/pose/pose-photos.ts";

test("all real-reference images are optimized local WebPs with traceable licenses", async () => {
  assert.equal(posePhotos.length, 8);
  assert.equal(new Set(posePhotos.map((p) => p.id)).size, posePhotos.length);
  let thumbnailBytes = 0;
  for (const p of posePhotos) {
    assert.match(p.source, /^https:\/\/commons.wikimedia.org\/wiki\/File:/);
    assert.ok(p.author && p.title && p.alt);
    assert.ok(["https://creativecommons.org/licenses/by/2.0/",
      "https://creativecommons.org/publicdomain/zero/1.0/"].includes(p.license.url));
    for (const path of [p.src, p.thumb]) {
      assert.match(path, /^\/poses\/photos\/[a-z-]+\.webp$/);
      const bytes = await readFile(new URL("../public" + path, import.meta.url));
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
      assert.ok(bytes.length < 110_000);
      if (path === p.thumb) thumbnailBytes += bytes.length;
    }
  }
  assert.ok(thumbnailBytes < 40_000);
});
test("the destination hint always resolves to an actual photo, never an old vector", () => {
  for (const hint of ["/poses/cafe.svg", "/poses/beach.svg", "/poses/street.svg", "", "/other"]) {
    assert.ok(posePhotos.some((p) => p.src === initialPosePhoto(hint)));
    assert.ok(initialPosePhoto(hint).endsWith(".webp"));
  }
  assert.notEqual(initialPosePhoto("/poses/cafe.svg"), initialPosePhoto("/poses/beach.svg"));
});
