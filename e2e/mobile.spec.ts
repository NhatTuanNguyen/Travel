import {test,expect} from "@playwright/test";
test("public install metadata and safe-area viewport are available without a session",async({request,page})=>{
  const response=await request.get("/manifest.webmanifest");
  expect(response.ok()).toBeTruthy();
  const manifest=await response.json();
  expect(manifest.name).toContain("ViVu");expect(manifest.start_url).toBe("/trips");expect(manifest.display).toBe("standalone");
  expect(manifest.icons.some(icon=>icon.sizes==="192x192")).toBeTruthy();
  expect(manifest.icons.some(icon=>icon.sizes==="512x512"&&icon.purpose==="maskable")).toBeTruthy();
  for(const path of ["/icons/vivu-192.png","/icons/vivu-512.png","/icons/vivu-180.png"]){
    const icon=await request.get(path);expect(icon.ok()).toBeTruthy();expect(icon.headers()["content-type"]).toContain("image/png");
  }
  await page.goto("/login");
  const content=await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(content).toContain("viewport-fit=cover");
  await expect(page.locator('link[rel="manifest"]').first()).toHaveAttribute("href","/manifest.webmanifest");
});
