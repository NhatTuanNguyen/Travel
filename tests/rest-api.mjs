import { test } from "node:test";
import assert from "node:assert/strict";
import { handleRest, ApiError } from "../app/lib/api/rest.ts";
import { tripMutation } from "../app/lib/api/mutation.ts";
import { withActivity } from "../app/lib/editTrip.ts";
import { balances, validMoneyExposure } from "../app/model.ts";

const id="00000000-0000-4000-8000-000000000101", lan="00000000-0000-4000-8000-000000000201", minh="00000000-0000-4000-8000-000000000202", outsider="00000000-0000-4000-8000-000000000203", a="00000000-0000-4000-8000-000000000301", e="00000000-0000-4000-8000-000000000302", token="00000000-0000-4000-8000-000000000401";
const template={id,name:"Hội An",place:"Hội An",start:"2026-12-28",end:"2026-12-30",budget:1000000,cover:"",owner:lan,members:[{id:lan,name:"Lan"},{id:minh,name:"Minh"}],events:[],expenses:[],payments:[],version:0};
function setup(){
  let trip=structuredClone(template), calls=[];
  const run=(user,method,path,body,ifMatch,query={})=>handleRest({
    user:{id:user,name:user===lan?"Lan":"Minh"},balances,validateMoney:validMoneyExposure,
    rpc:async(op,payload)=>{
      calls.push({op,payload});
      if(op==="list")return trip?.members.some(m=>m.id===user&&!m.removed)?[structuredClone(trip)]:[];
      if(op==="get")return trip?.id===payload.id&&trip.members.some(m=>m.id===user&&!m.removed)?structuredClone(trip):null;
      if(op==="save"){assert.equal(payload.version,trip.version);trip={...payload,version:trip.version+1};return id;}
      if(op==="create"){trip=structuredClone(payload);return payload.id;}
      if(op==="delete"){trip=null;return id;}
      if(op==="invite")return token;
      if(op==="revoke"||op==="remove"||op==="leave")return null;
      if(op==="member_preview")return {name:trip.name,host:"Lan"};
      if(op==="member_join")return id;
      if(op==="member_create"){trip={...payload,members:[...payload.members,...payload.guestNames.map((name,i)=>({id:"guest_"+i,name}))]};delete trip.guestNames;return trip;}
      if(op==="member_add"){trip={...trip,version:trip.version+1,members:[...trip.members,...payload.guestNames.map((name,i)=>({id:"guest_"+i,name}))]};return trip;}
      throw Error("unexpected op "+op);
    }
  },{method,path:path.split("/"),query:new URLSearchParams(query),body,ifMatch});
  return {run,calls,get trip(){return trip;}};
}
const rejects = (promise,status)=>assert.rejects(promise,e=>e instanceof ApiError&&e.status===status);
test("REST list and targeted reads respect membership",async()=>{
  const {run}=setup();
  assert.equal((await run(lan,"GET","trips")).data.length,1);
  assert.equal((await run(outsider,"GET","trips")).data.length,0);
  await rejects(run(outsider,"GET","trips/"+id),404);
  assert.equal((await run(minh,"GET","trips/"+id)).version,0);
  await rejects(run(lan,"GET","trips/not-a-uuid"),400);
});
test("server builds new trip identity and validates dates and budget",async()=>{
  const {run}=setup();
  await rejects(run(lan,"POST","trips",{name:"bad",start:"2026-02-30",end:"2026-03-01"}),400);
  const r=await run(minh,"POST","trips",{...template,owner:lan,members:template.members});
  assert.equal(r.status,201);assert.equal(r.data.owner,minh);assert.equal(r.data.members.length,1);
});
test("owner metadata changes are versioned",async()=>{
  const {run}=setup();
  await rejects(run(minh,"PATCH","trips/"+id,{name:"No"},'"0"'),403);
  await rejects(run(lan,"PATCH","trips/"+id,{name:"No"}),428);
  const r=await run(lan,"PATCH","trips/"+id,{name:"Mới",owner:minh},'"0"');
  assert.equal(r.data.owner,lan);assert.equal(r.data.name,"Mới");assert.equal(r.version,1);
  await rejects(run(lan,"PATCH","trips/"+id,{name:"Stale"},'"0"'),409);
});
test("member activity CRUD requires valid dates and version",async()=>{
  const {run}=setup();
  await rejects(run(minh,"POST","trips/"+id+"/activities",{id:a,name:"Cafe",date:"2027-01-01"},'"0"'),400);
  const r=await run(minh,"POST","trips/"+id+"/activities",{id:a,name:"Cafe",date:"2026-12-29",time:"13:30"},'"0"');
  assert.equal(r.status,201);assert.equal(r.data.events.length,1);
  await rejects(run(minh,"POST","trips/"+id+"/activities",{id:a,name:"Cafe",date:"2026-12-29"},'"1"'),409);
  const edit=await run(minh,"PATCH","activities/"+a,{time:"14:30"},'"1"',{tripId:id});assert.equal(edit.data.events[0].time,"14:30");
  const del=await run(minh,"DELETE","activities/"+a,undefined,'"2"',{tripId:id});assert.equal(del.data.events.length,0);
});
test("optional venue name round-trips via REST without rewriting legacy location", async()=>{
  const {run}=setup();
  const event={id:a,name:"Cà phê",date:template.start,place:"31 Sào Nam",placeName:" Túi Mơ To "};
  const added=await run(minh,"POST","trips/"+id+"/activities",event,'"0"');
  assert.equal(added.status,201);
  assert.equal(added.data.events[0].placeName,"Túi Mơ To");
  assert.equal(added.data.events[0].place,"31 Sào Nam");
  const edited=await run(minh,"PATCH","activities/"+a,{time:"11:00"},'"1"',{tripId:id});
  assert.equal(edited.data.events[0].placeName,"Túi Mơ To");
  assert.equal(edited.data.events[0].place,"31 Sào Nam");
  await rejects(run(minh,"PATCH","activities/"+a,{placeName:123},'"2"',{tripId:id}),400);
  await rejects(run(minh,"PATCH","activities/"+a,{placeName:"x".repeat(121)},'"2"',{tripId:id}),400);
  const cleared=await run(minh,"PATCH","activities/"+a,{placeName:""},'"2"',{tripId:id});
  assert.equal(cleared.data.events[0].placeName,"");
  assert.equal(cleared.data.events[0].place,"31 Sào Nam");
  const list=await run(minh,"GET","trips/"+id+"/activities");
  assert.equal(list.data[0].placeName,"");
  // Old client without a placeName field remains valid.
  const legacy=await run(minh,"POST","trips/"+id+"/activities",
    {id:e,name:"Quán cũ",date:template.start,place:"Hội An"},'"3"');
  assert.equal(legacy.status,201);
  assert.equal(legacy.data.events[1].placeName,undefined);
  assert.equal(legacy.data.events[1].place,"Hội An");
});
test("expense validation, immutable author, owner/member access, and settlement",async()=>{
  const {run}=setup();
  const cost={id:e,name:"Dinner",date:"2026-12-29",amount:101,payer:minh,people:[lan,minh],author:lan};
  await rejects(run(minh,"POST","trips/"+id+"/expenses",{...cost,people:[lan,lan]},'"0"'),400);
  const r=await run(minh,"POST","trips/"+id+"/expenses",cost,'"0"');
  assert.equal(r.data.expenses[0].author,minh);
  const p=await run(lan,"PATCH","expenses/"+e,{amount:103,author:lan},'"1"',{tripId:id});assert.equal(p.data.expenses[0].author,minh);
  await rejects(run(outsider,"DELETE","expenses/"+e,undefined,'"2"',{tripId:id}),404);
  await rejects(run(minh,"POST","trips/"+id+"/settlements",{from:lan,to:minh,amount:52},'"2"'),403);
  await rejects(run(lan,"POST","trips/"+id+"/settlements",{from:lan,to:minh,amount:53},'"2"'),400);
  const s=await run(lan,"POST","trips/"+id+"/settlements",{from:lan,to:minh,amount:52},'"2"');assert.equal(s.data.payments.length,1);assert.deepEqual(balances(s.data),[]);
});
test("invite/member/delete endpoints require owner and target",async()=>{
  const {run,calls}=setup();
  await rejects(run(minh,"POST","trips/"+id+"/invites",{}),403);
  assert.equal((await run(lan,"POST","trips/"+id+"/invites",{})).data,token);
  await run(lan,"DELETE","trips/"+id+"/invites/"+token);assert.equal(calls.at(-1).payload.token,token);
  await rejects(run(lan,"DELETE","trips/"+id+"/members/"+lan),400);
  await run(lan,"DELETE","trips/"+id+"/members/"+minh);
  await rejects(run(lan,"DELETE","trips/"+id+"/members/me"),403);
  await run(minh,"DELETE","trips/"+id+"/members/me");assert.equal(calls.at(-1).op,"leave");
  await rejects(run(minh,"DELETE","trips/"+id,undefined,'"0"'),403);
  await rejects(run(lan,"DELETE","trips/"+id,undefined,'"1"'),409);
  await run(lan,"DELETE","trips/"+id,undefined,'"0"');await rejects(run(lan,"GET","trips/"+id),404);
});
test("frontend maps an individual edit to the REST method with optimistic version",()=>{
  const old=structuredClone(template);const next=structuredClone(old);
  next.events.push({id:a,name:"Cafe",date:old.start,time:"",place:"",note:""});
  const add=tripMutation(old,next);assert.equal(add.method,"POST");assert.equal(add.path,"/api/trips/"+id+"/activities");assert.equal(add.version,0);
  const before=structuredClone(next);next.events[0].name="Lunch";
  assert.equal(tripMutation(before,next).path,"/api/activities/"+a+"?tripId="+id);
  assert.equal(tripMutation(next,before).method,"PATCH");
  next.name="Changed";assert.throws(()=>tripMutation(before,next),/từng mục/);
  assert.equal(tripMutation(old,old),null);
});

test("REST rejects aggregate exposure overflow before invoking save RPC",async()=>{
  const {run,calls}=setup();
  const first={id:e,name:"Large",date:"2026-12-28",amount:Number.MAX_SAFE_INTEGER-1,payer:lan,people:[minh]};
  await run(lan,"POST","trips/"+id+"/expenses",first,'"0"');
  await rejects(run(lan,"POST","trips/"+id+"/expenses",{...first,id:a,amount:2},'"1"'),400);
  assert.equal(calls.filter(c=>c.op==="save").length,1);
});

// The REST mutation response uses JS field insertion order. A full-list refresh
// from PostgreSQL JSONB can return the same version with reordered object keys
// while a form still holds the earlier snapshot.
function jsonbObject(value) {
  if (Array.isArray(value)) return value.map(jsonbObject);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort((a,b) => a.length - b.length || a.localeCompare(b))
        .map(key => [key,jsonbObject(value[key])])
    );
  }
  return value;
}
const existingActivity = {id:a,name:"Cafe",date:template.start,time:"09:00",place:"Quán thử nghiệm",note:"Ghi chú"};
const existingExpense = {id:e,name:"Lunch",date:template.start,payer:lan,category:"Ăn uống",amount:101,people:[lan,minh],author:lan};
const priorPayment = {from:minh,to:lan,amount:50};

test("adding an activity after same-version JSONB refresh sends only one POST",()=>{
  const dialogSnapshot={...structuredClone(template),version:4,events:[existingActivity]};
  const current=jsonbObject(dialogSnapshot);
  assert.notEqual(JSON.stringify(current.events[0]),JSON.stringify(existingActivity));
  const form = new FormData();
  for (const [key,value] of Object.entries({name:"Cafe sáng",date:template.start,time:"10:00",place:"Quán thử nghiệm",note:"Ghi chú mới"})) form.set(key,value);
  const next=withActivity(dialogSnapshot,form);
  const newActivity=next.events.at(-1);
  assert.deepEqual(tripMutation(current,next),{method:"POST",path:"/api/trips/"+id+"/activities",body:newActivity,version:4});
});

test("same-version reordered JSONB is a no-op and permits metadata, expense and activity edits",()=>{
  const dialogSnapshot={...structuredClone(template),version:4,events:[existingActivity],expenses:[existingExpense],payments:[priorPayment]};
  const current=jsonbObject(dialogSnapshot);
  assert.equal(tripMutation(current,dialogSnapshot),null);
  const settings={...dialogSnapshot,budget:3000000};
  assert.equal(tripMutation(current,settings).path,"/api/trips/"+id);
  const newExpense={...existingExpense,id:"new-expense",name:"Taxi",amount:10000};
  const addExpense=tripMutation(current,{...dialogSnapshot,expenses:[...dialogSnapshot.expenses,newExpense]});
  assert.deepEqual(addExpense,{method:"POST",path:"/api/trips/"+id+"/expenses",body:newExpense,version:4});
  const editedActivity={...existingActivity,time:"10:30"};
  const edit=tripMutation(current,{...dialogSnapshot,events:[editedActivity]});
  assert.equal(edit.method,"PATCH");assert.equal(edit.body.time,"10:30");
  const deleted=tripMutation(current,{...dialogSnapshot,events:[]});
  assert.equal(deleted.method,"DELETE");
  const payment={from:minh,to:lan,amount:10};
  assert.deepEqual(tripMutation(current,{...dialogSnapshot,payments:[priorPayment,payment]}),{method:"POST",path:"/api/trips/"+id+"/settlements",body:payment,version:4});
});

test("semantic equality still rejects stale, real multi-item edits, reordered share membership and altered historical payments",()=>{
  const before={...structuredClone(template),version:5,events:[existingActivity],expenses:[existingExpense],payments:[priorPayment]};
  const current=jsonbObject(before);
  assert.throws(()=>tripMutation({...current,version:6},before),/Dữ liệu đã thay đổi/);
  assert.throws(()=>tripMutation(current,{...before,name:"Changed",events:[{...existingActivity,name:"Changed"}]}),/từng mục/);
  assert.throws(()=>tripMutation(current,{...before,members:[...before.members].reverse()}),/Thành viên/);
  assert.throws(()=>tripMutation(current,{...before,payments:[{...priorPayment,amount:51}]}),/thanh toán/);
  const reordered={...existingExpense,people:[...existingExpense.people].reverse()};
  assert.equal(tripMutation(current,{...before,expenses:[reordered]}).method,"PATCH");
});

test("manual expense REST split is exact, partial changes preserve mapping, explicit null clears",async()=>{
  const {run}=setup();
  const cost={id:e,name:"Manual",date:template.start,amount:101,payer:lan,people:[lan,minh],shares:[20,81]};
  for(const shares of [[20,80],[101],[-1,102],[1.5,99.5],["20",81],{lan:20,minh:81}])
    await rejects(run(lan,"POST","trips/"+id+"/expenses",{...cost,shares},'"0"'),400);
  const added=await run(lan,"POST","trips/"+id+"/expenses",cost,'"0"');
  assert.deepEqual(added.data.expenses[0].shares,[20,81]);
  assert.deepEqual(balances(added.data),[{from:minh,to:lan,amount:81}]);
  const reordered=await run(lan,"PATCH","expenses/"+e,{people:[minh,lan]},'"1"',{tripId:id});
  assert.deepEqual(reordered.data.expenses[0].shares,[81,20]);
  await rejects(run(lan,"PATCH","expenses/"+e,{amount:100},'"2"',{tripId:id}),400);
  await rejects(run(lan,"PATCH","expenses/"+e,{people:[minh]},'"2"',{tripId:id}),400);
  const named=await run(lan,"PATCH","expenses/"+e,{name:"Renamed"},'"2"',{tripId:id});
  assert.deepEqual(named.data.expenses[0].shares,[81,20]);
  const cleared=await run(lan,"PATCH","expenses/"+e,{shares:null},'"3"',{tripId:id});
  assert.equal(cleared.data.expenses[0].shares,null);
  assert.deepEqual(balances(cleared.data),[{from:minh,to:lan,amount:51}]);
});

test("manual member REST creation, owner and version checks, explicit link",async()=>{
  const {run,calls}=setup();
  const created=await run(lan,"POST","trips",{...template,guestNames:[" Bạn A ","Bạn B"]});
  assert.equal(created.data.members.length,3);
  assert.deepEqual(calls.at(-1).payload.guestNames,["Bạn A","Bạn B"]);
  await rejects(run(lan,"POST","trips",{...template,guestNames:[123]}),400);
  await rejects(run(minh,"POST","trips/"+id+"/members",{guestNames:["No"]},'"0"'),404);
  const added=await run(lan,"POST","trips/"+id+"/members",{guestNames:["Bạn C"]},'"0"');
  assert.equal(added.data.version,1);
  await rejects(run(lan,"POST","trips/"+id+"/members",{guestNames:["Stale"]},'"0"'),409);
  const guest="guest_00000000-0000-4000-8000-000000000456";
  await run(outsider,"POST","invites/"+token+"/accept",{member:guest});
  assert.equal(calls.at(-1).op,"member_join");
  assert.equal(calls.at(-1).payload.member,guest);
  await rejects(run(outsider,"POST","invites/"+token+"/accept",{member:lan}),400);
});

test("long itinerary edit emits only the changed activity",()=>{
  const events = Array.from({ length: 1500 }, (_,i)=>({ ...existingActivity, id:"event-"+i }));
  const before = {...structuredClone(template),events};
  const next = {...before,events:events.map(e=>e.id==="event-912"? {...e,name:"Updated location"}:e)};
  assert.deepEqual(tripMutation(before,next), {
    method:"PATCH", path:"/api/activities/event-912?tripId="+id,
    body:next.events[912], version:0,
  });
});
