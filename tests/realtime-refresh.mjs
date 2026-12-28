import {test} from "node:test";
import assert from "node:assert/strict";
import {createRefreshCoordinator} from "../app/lib/api/refresh.ts";
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(r=>setImmediate(r));
function setup(){
  const queue=[],values=[],errors=[];
  const c=createRefreshCoordinator(()=>{const d=deferred();queue.push(d);return d.promise;},v=>values.push(v),e=>errors.push(e));
  return {c,queue,values,errors};
}
test("refresh coalesces bursty notifications into at most one queued request",async()=>{
  const {c,queue,values}=setup();void c.refresh();void c.refresh();void c.refresh();
  assert.equal(queue.length,1);queue[0].resolve(1);await tick();assert.equal(queue.length,2);
  queue[1].resolve(2);await tick();assert.deepEqual(values,[1,2]);
});
test("in-flight fetch from before a mutation cannot overwrite saved data",async()=>{
  const {c,queue,values}=setup();void c.refresh();c.beginMutation();c.endMutation();
  queue[0].resolve("stale");await tick();assert.deepEqual(values,[]);assert.equal(queue.length,2);
  queue[1].resolve("canonical");await tick();assert.deepEqual(values,["canonical"]);
});
test("events during local mutation wait and fetch after settlement",async()=>{
  const {c,queue,values}=setup();c.beginMutation();void c.refresh();void c.refresh();
  assert.equal(queue.length,0);c.endMutation();assert.equal(queue.length,1);
  queue[0].resolve("saved");await tick();assert.deepEqual(values,["saved"]);
});
test("dispose stops pending and later work; network errors can recover",async()=>{
  const {c,queue,values,errors}=setup();void c.refresh();queue[0].reject(Error("offline"));await tick();assert.equal(errors.length,1);
  void c.refresh();c.dispose();queue[1].resolve("too late");await tick();void c.refresh();assert.equal(queue.length,2);assert.deepEqual(values,[]);
});
