// End-to-end HTTP check of the actual Next Route Handler against a local mock.
// No real Supabase key, account, mail, or database is used.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";

const listen = async server => {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return server.address().port;
};
const fakeKey = "sb_publishable_test_only";
const calls = [];
const upstream = createServer(async (req,res)=>{
  const chunks=[];
  for await (const chunk of req) chunks.push(chunk);
  const body=JSON.parse(Buffer.concat(chunks).toString() || "{}");
  calls.push({url:req.url,auth:req.headers.authorization,apikey:req.headers.apikey,body});
  let status=200;
  let result;
  if (req.headers.authorization==="Bearer invalid-token") {
    status=401; result={code:"PGRST301",message:"JWT expired"};
  } else if (req.headers.authorization!=="Bearer synthetic-user-token" || req.headers.apikey!==fakeKey) {
    status=403; result={code:"42501",message:"permission denied"};
  } else if (body.op==="list") result=[{id:"demo-trip",name:"Integration test"}];
  else if (body.op==="save") result=body.payload.id;
  else {
    status=400; result={code:"P0001",message:"Sai nghiệp vụ"};
  }
  res.writeHead(status,{"Content-Type":"application/json"});
  res.end(JSON.stringify(result));
});
const upstreamPort=await listen(upstream);
const portProbe=createServer();
const appPort=await listen(portProbe);
await new Promise(r=>portProbe.close(r));
const base=`http://127.0.0.1:${appPort}`;
let logs="";
const child=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),"dev","--webpack","--hostname","127.0.0.1","--port",String(appPort)],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${upstreamPort}`,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:fakeKey,NEXT_TELEMETRY_DISABLED:"1"},
  stdio:["ignore","pipe","pipe"],
});
child.stdout.on("data",d=>logs+=d);
child.stderr.on("data",d=>logs+=d);
let failed=false;
async function post(body,token,raw=false) {
  const response=await fetch(base+"/api/travel",{
    method:"POST",
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:raw?body:JSON.stringify(body),
    signal:AbortSignal.timeout(60000),
  });
  return {status:response.status,json:await response.json(),cache:response.headers.get("cache-control")};
}
try {
  let ready=false;
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw Error("Next exited before startup");
    try {
      const res=await fetch(base+"/api/travel",{signal:AbortSignal.timeout(5000)});
      if(res.status===405){ready=true;break;}
    } catch { /* server is compiling */ }
    await delay(500);
  }
  assert.ok(ready,"Next route did not become ready");
  assert.equal((await post({op:"list",payload:{}})).status,401);
  assert.equal((await post("{", "synthetic-user-token",true)).status,400);
  assert.equal((await post({op:"unknown",payload:{}},"synthetic-user-token")).status,400);
  assert.equal(calls.length,0);
  const list=await post({op:"list",payload:{}},"synthetic-user-token");
  assert.equal(list.status,200);
  assert.equal(list.cache,"no-store");
  assert.equal(list.json.data[0].name,"Integration test");
  assert.equal(calls[0].url,"/rest/v1/rpc/travel");
  assert.equal(calls[0].auth,"Bearer synthetic-user-token");
  assert.equal(calls[0].apikey,fakeKey);
  assert.deepEqual(calls[0].body,{op:"list",payload:{}});
  assert.equal((await post({op:"save",payload:{id:"t1"}},"synthetic-user-token")).json.data,"t1");
  assert.equal((await post({op:"list",payload:{}},"invalid-token")).status,401);
  assert.equal((await post({op:"list",payload:{}},"outsider")).status,403);
  assert.equal((await post({op:"join",payload:{}},"synthetic-user-token")).status,400);
  await new Promise(resolve=>upstream.close(resolve));
  assert.equal((await post({op:"list",payload:{}},"synthetic-user-token")).status,503);
  console.log("PASS actual Next HTTP route: token/JSON/op checks, legacy RPC list/save, no-store, 401/403/400 and upstream unavailable");
} catch(e) {
  failed=true;
  console.error(e,logs.slice(-5000));
} finally {
  child.kill("SIGTERM");
  if(upstream.listening) await new Promise(resolve=>upstream.close(resolve));
  if(child.exitCode===null)await Promise.race([once(child,"exit"),delay(5000)]);
  if(child.exitCode===null)child.kill("SIGKILL");
}
if(failed)process.exitCode=1;
