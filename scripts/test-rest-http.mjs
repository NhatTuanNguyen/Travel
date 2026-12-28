import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
const lan="00000000-0000-4000-8000-000000000201",id="00000000-0000-4000-8000-000000000101",a="00000000-0000-4000-8000-000000000301";
const user={id:lan,email:"lan@example.invalid",user_metadata:{display_name:"Lan"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01T00:00:00Z"};
const token=["eyJhbGciOiJIUzI1NiJ9",Buffer.from(JSON.stringify({sub:lan,exp:Math.floor(Date.now()/1000)+3600})).toString("base64url"),"fake"].join(".");
const fakeKey="sb_publishable_test_only";
let trip=null, writes=0;
const mock=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  const body=JSON.parse(Buffer.concat(chunks).toString()||"{}");
  let status=200,data;
  if(req.headers.authorization!=="Bearer "+token||req.headers.apikey!==fakeKey){status=401;data={code:"bad_jwt",message:"invalid"};}
  else if(req.url==="/auth/v1/user")data=user;
  else if(req.url==="/rest/v1/rpc/travel"){
    const {op,payload}=body;
    if(op==="list")data=trip?[trip]:[];
    else if(op==="get")data=trip?.id===payload.id?trip:null;
    else if(op==="create"){trip=payload;data=payload.id;writes++;}
    else if(op==="save"){assert.equal(payload.version,trip.version);trip={...payload,version:trip.version+1};data=trip.id;writes++;}
    else if(op==="delete"){trip=null;data=id;writes++;}
    else{status=400;data={code:"P0001",message:"Unsupported"};}
  }else{status=404;data={message:"Unknown"};}
  res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));
});
const listen=async s=>{s.listen(0,"127.0.0.1");await once(s,"listening");return s.address().port};
const upstream=await listen(mock);
const probe=createServer(),port=await listen(probe);await new Promise(r=>probe.close(r));
const base="http://127.0.0.1:"+port;
const child=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),"dev","--webpack","--hostname","127.0.0.1","--port",String(port)],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:"+upstream,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:fakeKey,NEXT_TELEMETRY_DISABLED:"1"},stdio:["ignore","pipe","pipe"]
});
let logs="",failed=false;child.stdout.on("data",d=>logs+=d);child.stderr.on("data",d=>logs+=d);
async function call(method,path,body,version,authorization=token){
  const r=await fetch(base+path,{method,headers:{...(authorization?{Authorization:"Bearer "+authorization}:{}),...(body===undefined?{}:{"Content-Type":"application/json"}),...(version===undefined?{}:{"If-Match":'"'+version+'"'}),},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"manual",signal:AbortSignal.timeout(60000)});
  return {status:r.status,json:await r.json(),etag:r.headers.get("etag"),cache:r.headers.get("cache-control")};
}
try{
  let ready=false;for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error("Next stopped");try{const r=await call("GET","/api/trips",undefined,undefined,null);if(r.status===401){ready=true;break;}}catch{}await delay(500);}
  assert.ok(ready);
  assert.equal((await call("GET","/api/trips",undefined,undefined,"invalid")).status,401);
  assert.deepEqual((await call("GET","/api/trips")).json.data,[]);
  const created=await call("POST","/api/trips",{id,name:"Test",place:"Hội An",start:"2026-12-28",end:"2026-12-30"});
  assert.equal(created.status,201);assert.equal(created.json.data.owner,lan);assert.equal(created.etag,'"0"');assert.match(created.cache,/no-store/);
  let cached=await fetch(base+"/api/trips/"+id,{headers:{Authorization:"Bearer "+token,"If-None-Match":'"0"'}});
  assert.equal(cached.status,304);assert.equal(await cached.text(),"");assert.match(cached.headers.get("cache-control"),/no-store/);
  cached=await fetch(base+"/api/trips/"+id,{headers:{Authorization:"Bearer invalid","If-None-Match":'"0"'}});
  assert.equal(cached.status,401);
  const activity=await call("POST","/api/trips/"+id+"/activities",{id:a,name:"Cafe",date:"2026-12-29",time:"09:30"},0);
  assert.equal(activity.status,201);assert.equal(activity.etag,'"1"');assert.equal(activity.json.data.events.length,1);
  assert.equal((await call("PATCH","/api/activities/"+a+"?tripId="+id,{time:"10:30"},0)).status,409);
  const edited=await call("PATCH","/api/activities/"+a+"?tripId="+id,{time:"10:30"},1);assert.equal(edited.status,200);assert.equal(edited.json.data.events[0].time,"10:30");
  assert.equal((await call("DELETE","/api/trips/"+id,undefined,1)).status,409);
  assert.equal((await call("DELETE","/api/trips/"+id,undefined,2)).status,200);
  assert.equal((await call("GET","/api/trips/"+id)).status,404);assert.equal(writes,4);
  cached=await fetch(base+"/api/trips/"+id,{headers:{Authorization:"Bearer "+token,"If-None-Match":'"2"'}});
  assert.equal(cached.status,404);
  console.log("PASS actual REST HTTP: authorized list/create, ETag/If-Match, version conflict, activity edit, owner delete, 404/no-store");
}catch(e){failed=true;console.error(e,logs.slice(-7000));}
finally{child.kill("SIGTERM");if(mock.listening)await new Promise(r=>mock.close(r));if(child.exitCode===null)await Promise.race([once(child,"exit"),delay(5000)]);if(child.exitCode===null)child.kill("SIGKILL");}
if(failed)process.exitCode=1;
