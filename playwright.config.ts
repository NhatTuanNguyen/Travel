import { defineConfig, devices } from "@playwright/test";
const port=Number(process.env.VIVU_E2E_APP_PORT??3041);
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
export default defineConfig({
  testDir:"./e2e",
  timeout:120_000,
  expect:{timeout:15_000},
  workers:1,
  retries:0,
  reporter:"list",
  use:{
    ...devices["Desktop Chrome"],
    baseURL:"http://127.0.0.1:"+port,
    trace:"retain-on-failure",
    screenshot:"only-on-failure",
    launchOptions:{...(executablePath?{executablePath}:{}),args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]},
  },
  webServer:{
    command:"node scripts/e2e-server.mjs",
    url:"http://127.0.0.1:"+port+"/login",
    reuseExistingServer:false,
    timeout:120_000,
  },
});
