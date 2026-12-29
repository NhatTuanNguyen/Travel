// Production demo-mode camera/IndexedDB smoke test. Run npm run build with
// both NEXT_PUBLIC_SUPABASE_* variables blank first. No hosted dependencies.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "@playwright/test";
const port=Number(process.env.VIVU_DEMO_TEST_PORT??3042),base="http://127.0.0.1:"+port;
let logs="",browser,failed=false;
const child=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(port)],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"",NEXT_TELEMETRY_DISABLED:"1"},stdio:["ignore","pipe","pipe"]
});
child.stdout.on("data",d=>logs+=d);child.stderr.on("data",d=>logs+=d);
try{
  let ready=false;
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw Error("Production server stopped");
    try{if((await fetch(base+"/trips",{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}
    await delay(400);
  }
  assert.ok(ready);
  browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,permissions:["camera"]});
  await context.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  const page=await context.newPage();
  await page.goto(base+"/trips/dalat/pose");
  await page.getByRole("button",{name:"Bật camera"}).click();
  await page.waitForFunction(()=>document.querySelector("video")?.videoWidth>0);
  await page.getByTestId("pose-overlay").waitFor({state:"visible"});
  await page.waitForFunction(()=>document.querySelector(".pose-overlay img")?.naturalWidth>0 && getComputedStyle(document.querySelector(".pose-overlay img")).visibility==="visible");
  const fit=await page.getByTestId("pose-overlay").evaluate(el=>{
    const img=el.querySelector("img"), frame=el.getBoundingClientRect(), image=img.getBoundingClientRect();
    return {frameWidth:frame.width,frameHeight:frame.height,imageWidth:image.width,imageHeight:image.height,aspect:img.naturalWidth/img.naturalHeight};
  });
  assert.ok(fit.imageWidth>=fit.frameWidth-1 && fit.imageHeight>=fit.frameHeight-1,"Reference must cover the actual video frame.");
  assert.ok(Math.abs(fit.imageWidth/fit.imageHeight-fit.aspect)<.01,"Reference must retain its original aspect ratio.");
  const stage=page.getByTestId("pose-stage");
  await stage.focus();
  for(let i=0;i<8;i++)await stage.press("-");
  await page.waitForFunction(()=>{
    const frame=document.querySelector(".pose-frame").getBoundingClientRect(),img=document.querySelector(".pose-overlay img").getBoundingClientRect();
    return img.width<=frame.width+1&&img.height<=frame.height+1;
  });
  await page.getByRole("button",{name:"Reset"}).click();
  assert.equal(await page.locator(".pose-screen").evaluate(e=>Math.round(e.getBoundingClientRect().height)),844);
  await mkdir("test-results",{recursive:true});
  await page.screenshot({path:"test-results/pose-demo-mobile.png"});
  await page.getByRole("button",{name:"Chụp ảnh"}).click();
  await page.getByTestId("clean-preview").waitFor({state:"visible"});
  await page.getByRole("button",{name:"Lưu album"}).click();
  await page.getByRole("button",{name:"Đã lưu"}).waitFor();
  await page.getByRole("link",{name:"Xem album chuyến đi"}).click();
  await page.getByRole("img",{name:"Ảnh trong album chuyến đi"}).waitFor();
  await page.reload();
  await page.getByRole("img",{name:"Ảnh trong album chuyến đi"}).waitFor();
  await page.screenshot({path:"test-results/pose-demo-album.png"});
  await page.getByRole("button",{name:"Xem ảnh",exact:true}).first().click();
  await page.getByRole("img",{name:"Ảnh gốc chuyến đi"}).waitFor();
  await page.getByRole("button",{name:"Đóng xem ảnh"}).click();
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Xóa ảnh"}).click();
  await page.getByText("Chưa có ảnh",{exact:true}).waitFor();
  console.log("PASS production demo: camera JPEG, local IndexedDB album, persisted thumbnail/full preview and delete.");

  // A separate browser profile simulates an existing v1 demo album, without
  // touching real browser storage. Include enough photos for three pages plus
  // a photo from another trip to detect accidental cross-trip enumeration.
  const legacyContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{
    await legacyContext.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const legacy=await legacyContext.newPage();
    await legacy.goto(base+"/trips/dalat/itinerary");
    const expected=await legacy.evaluate(async()=>{
      const canvas=document.createElement("canvas");
      canvas.width=32;canvas.height=32;
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#ef4444";ctx.fillRect(0,0,32,32);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      const database=await new Promise((resolve,reject)=>{
        const open=indexedDB.open("vivu-photo-album",1);
        open.onupgradeneeded=()=>{
          const store=open.result.createObjectStore("photos",{keyPath:"id"});
          store.createIndex("trip","tripId");
        };
        open.onsuccess=()=>resolve(open.result);
        open.onerror=()=>reject(open.error);
      });
      const tx=database.transaction("photos","readwrite"),store=tx.objectStore("photos");
      const dates=[];
      for(let i=1;i<=25;i++){
        const id="legacy-"+String(i).padStart(2,"0");
        const createdAt=new Date(Date.UTC(2020,0,i,12)).toISOString();
        dates.unshift(new Date(createdAt).toLocaleDateString("vi-VN"));
        store.put({id,tripId:"dalat",ownerId:"Lan",path:id,createdAt,blob});
      }
      store.put({id:"other-trip",tripId:"other",ownerId:"Lan",path:"other-trip",createdAt:"2030-01-01T12:00:00.000Z",blob});
      await new Promise((resolve,reject)=>{
        tx.oncomplete=resolve;
        tx.onerror=()=>reject(tx.error);
      });
      database.close();
      // Fail if v2 uses the previous unbounded album query.
      const getAll=IDBIndex.prototype.getAll;
      IDBIndex.prototype.getAll=function(...args){
        if(this.name==="trip"||this.name==="tripCreated")throw Error("Unbounded album read");
        return getAll.apply(this,args);
      };
      return dates;
    });
    await legacy.getByRole("link",{name:"Album",exact:true}).click();
    const cards=legacy.locator(".album-card");
    const loadMore=legacy.getByRole("button",{name:"Tải thêm ảnh"});
    const waitCards=n=>legacy.waitForFunction(count=>document.querySelectorAll(".album-card").length===count,n);
    const dates=()=>legacy.locator(".album-card-footer small").allTextContents();
    await waitCards(12);
    assert.deepEqual(await dates(),expected.slice(0,12));
    await loadMore.click();await waitCards(24);
    assert.deepEqual(await dates(),expected.slice(0,24));
    await loadMore.click();await waitCards(25);
    assert.deepEqual(await dates(),expected);
    assert.equal(await loadMore.count(),0);
    assert.equal(await cards.count(),25);
    await legacy.getByRole("button",{name:"Xem ảnh",exact:true}).first().click();
    await legacy.getByRole("img",{name:"Ảnh gốc chuyến đi"}).waitFor();
    await legacy.getByRole("button",{name:"Đóng xem ảnh"}).click();
    const persisted=await legacy.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const open=indexedDB.open("vivu-photo-album");
        open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);
      });
      const store=db.transaction("photos").objectStore("photos");
      const count=await new Promise((resolve,reject)=>{
        const request=store.count();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      const result={version:db.version,count,index:store.indexNames.contains("tripCreated")};
      db.close();return result;
    });
    assert.deepEqual(persisted,{version:2,count:26,index:true});
    await legacy.reload();await waitCards(12);
    assert.deepEqual(await dates(),expected.slice(0,12));
    console.log("PASS production demo: upgraded v1 album in-place, all 26 records preserved, ordered 12/24/25 pages and reload.");
  }finally{await legacyContext.close();}
}catch(e){failed=true;console.error(e,logs.slice(-5000));}
finally{
  await browser?.close();
  child.kill("SIGTERM");if(child.exitCode===null)await Promise.race([once(child,"exit"),delay(5000)]);
  if(child.exitCode===null)child.kill("SIGKILL");
}
if(failed)process.exitCode=1;
