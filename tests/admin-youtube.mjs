import { test } from "node:test";
import assert from "node:assert/strict";
import { parseYouTubeVideo, youtubeEmbedUrl } from "../app/lib/admin/youtube.ts";

const id = "AbCdEf012_-";
test("YouTube viewer accepts normal, mobile, short, live, Shorts and privacy-enhanced URLs", () => {
  for (const input of [
    id, " " + id + " ",
    "https://www.youtube.com/watch?v=" + id + "&si=ignored",
    "youtube.com/watch?v=" + id,
    "https://m.youtube.com/watch?v=" + id,
    "https://youtu.be/" + id,
    "https://www.youtube.com/shorts/" + id,
    "https://www.youtube.com/live/" + id,
    "https://www.youtube.com/embed/" + id,
    "https://www.youtube-nocookie.com/embed/" + id,
  ]) assert.deepEqual(parseYouTubeVideo(input), { id, start: 0 }, input);
});

test("timestamps are converted to seconds and other input parameters are not forwarded", () => {
  for (const input of [
    "https://youtu.be/" + id + "?t=93",
    "https://www.youtube.com/watch?v=" + id + "#t=1m33s",
    "https://youtube.com/live/" + id + "?start=93",
  ]) {
    assert.deepEqual(parseYouTubeVideo(input), { id, start: 93 });
    assert.equal(youtubeEmbedUrl(parseYouTubeVideo(input)), "https://www.youtube-nocookie.com/embed/" + id + "?rel=0&playsinline=1&start=93");
  }
  assert.equal(parseYouTubeVideo("https://youtu.be/" + id + "?t=-30").start, 0);
  assert.equal(parseYouTubeVideo("https://youtu.be/" + id + "?t=99999999999999999999").start, 0);
});

test("arbitrary URLs, malformed IDs, playlists and crafted URLs are rejected", () => {
  for (const input of [
    "", "short", "javascript:alert(1)", "data:text/html,test",
    "https://evil.example/watch?v=" + id,
    "https://youtube.com.evil.example/watch?v=" + id,
    "https://youtube.com@evil.example/watch?v=" + id,
    "https://evil.example@youtube.com/watch?v=" + id,
    "https://youtube.com:8443/watch?v=" + id,
    "https://youtu.be/" + id + "/extra",
    "https://www.youtube.com/playlist?list=" + id,
    "https://www.youtube.com/watch?v=" + id + "&v=other",
    "https://www.youtube.com/watch?v=" + id + "X",
    "https://www.youtube.com/watch?v=%3Cscript%3E",
    "https://www.youtube-nocookie.com/watch?v=" + id,
    "https://youtu.be/%2F" + id,
    "https://www.youtube.com\\evil.example/watch?v=" + id,
    "https://www.youtube.com/watch?v=" + id + "\ntext",
  ]) assert.equal(parseYouTubeVideo(input), null, input);
});
