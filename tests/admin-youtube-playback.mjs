import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPosition, parseResumePosition, samplePlayback, PLAYER_STATE, STALL_MS, playerErrorMessage } from "../app/lib/admin/youtube-playback.ts";
import { youtubeEmbedUrl } from "../app/lib/admin/youtube.ts";

test("resume timestamps preserve seconds and reject invalid values", () => {
  for (const [text, seconds] of [["1:00",60],["60",60],["1:01:05",3665],["0:00",0],["12:05",725]])
    assert.equal(parseResumePosition(text),seconds);
  for (const text of ["","1:60","-1","0:2","abc","9999999999999","2:71:00"])
    assert.equal(parseResumePosition(text),null);
  assert.equal(formatPosition(62.9),"1:02");
  assert.equal(formatPosition(3665),"1:01:05");
  const url=new URL(youtubeEmbedUrl({id:"AbCdEf012_-",start:62},"https://vivu.example"));
  assert.equal(url.origin,"https://www.youtube-nocookie.com");
  assert.equal(url.searchParams.get("start"),"62");
  assert.equal(url.searchParams.get("enablejsapi"),"1");
  assert.equal(url.searchParams.get("origin"),"https://vivu.example");
});

test("watchdog notices a stalled playing/buffering transition and recovers on real progress", () => {
  let s={position:60,since:0,status:"playing"};
  s=samplePlayback(s,PLAYER_STATE.buffering,60,4000);
  assert.equal(s.status,"buffering");
  s=samplePlayback(s,PLAYER_STATE.playing,60,STALL_MS);
  assert.equal(s.status,"stalled");
  s=samplePlayback(s,PLAYER_STATE.playing,60.6,STALL_MS+2000);
  assert.equal(s.status,"playing");
  assert.equal(s.since,STALL_MS+2000);
  s=samplePlayback(s,PLAYER_STATE.paused,60.6,99_000);
  assert.equal(s.status,"paused");
  s=samplePlayback(s,PLAYER_STATE.playing,60.6,999_000);
  assert.equal(s.status,"playing");
});
test("normal end and API errors are not treated as playback stalls",()=>{
  const s=samplePlayback({position:60,since:0,status:"playing"},PLAYER_STATE.ended,65,30_000);
  assert.equal(s.status,"ended");
  assert.match(playerErrorMessage(150),/không cho phép phát nhúng/);
  assert.match(playerErrorMessage(5),/HTML5/);
});
