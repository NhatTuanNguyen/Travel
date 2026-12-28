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
  const fit=await page.getByTestId("pose-overlay").evaluate(el=>({frame:el.getBoundingClientRect().height,image:el.querySelector("img").getBoundingClientRect().height}));
  assert.ok(fit.image<=fit.frame+1,"Reference must fit the actual video frame.");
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
}catch(e){failed=true;console.error(e,logs.slice(-5000));}
finally{
  await browser?.close();
  child.kill("SIGTERM");if(child.exitCode===null)await Promise.race([once(child,"exit"),delay(5000)]);
  if(child.exitCode===null)child.kill("SIGKILL");
}
if(failed)process.exitCode=1;
