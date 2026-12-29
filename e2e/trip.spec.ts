import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { readFile } from "node:fs/promises";

const appOrigin="http://127.0.0.1:"+(process.env.VIVU_E2E_APP_PORT??3041);
const mockOrigin="http://127.0.0.1:"+(process.env.VIVU_E2E_SUPABASE_PORT??55431);
async function localOnly(context:BrowserContext){
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    return [appOrigin,mockOrigin].includes(url.origin)?route.continue():route.abort();
  });
}
async function login(page:Page,email:string){
  await expect(page).toHaveURL(/\/login\?/);
  await page.getByLabel("Email",{exact:true}).fill(email);
  await page.getByRole("button",{name:"Gửi mã đăng nhập"}).click();
  await page.getByRole("textbox",{name:/Mã gửi đến/}).fill("123456");
  await page.getByRole("button",{name:"Đăng nhập",exact:true}).click();
}
test("two-account real browser trip workflow, authorization and settlement",async({page,browser,context})=>{
  await localOnly(context);
  await page.goto("/trips");
  await login(page,"lan@example.invalid");
  await expect(page.getByRole("heading",{name:/Xin chào, Lan/})).toBeVisible();
  await page.getByRole("button",{name:"Tạo chuyến đi"}).click();
  let dialog=page.getByRole("dialog");
  await dialog.getByRole("textbox",{name:"Tên chuyến đi"}).fill("Chuyến test E2E");
  await dialog.getByLabel("Điểm đến",{exact:true}).fill("Hội An");
  await dialog.getByLabel("Ngân sách (₫)").fill("100000");
  await dialog.getByRole("button",{name:"Lưu",exact:true}).click();
  await expect(page).toHaveURL(/\/trips\/[a-f0-9-]+\/itinerary$/);
  const tripUrl=page.url().replace(/\/itinerary$/,"");
  await page.goto("/trips");
  await page.getByRole("searchbox",{name:"Tìm chuyến đi"}).fill("hoi an");
  await expect(page.getByRole("heading",{name:"Chuyến test E2E",exact:true,level:3})).toBeVisible();
  await page.goto(tripUrl+"/itinerary");
  await expect(page.locator('iframe[title="Bản đồ điểm đến"]')).toHaveCount(1);
  await page.getByRole("button",{name:"Ẩn bản đồ"}).click();
  await expect(page.locator('iframe[title="Bản đồ điểm đến"]')).toHaveCount(0);
  await page.getByRole("button",{name:"Hiển thị bản đồ"}).click();
  await expect(page.locator('iframe[title="Bản đồ điểm đến"]')).toHaveCount(1);
  await page.getByRole("button",{name:"Thêm hoạt động"}).first().click();
  dialog=page.getByRole("dialog");
  await dialog.getByRole("textbox",{name:"Tên hoạt động"}).fill("Cà phê E2E");
  await dialog.getByLabel("Giờ",{exact:true}).fill("09:30");
  await dialog.getByLabel("Tên địa điểm").fill("Quán Cửa Đại");
  await dialog.getByLabel("Địa chỉ hoặc link bản đồ").fill("31 Trần Quý Cáp");
  const targeted=page.waitForResponse(response=>response.request().method()==="GET"&&response.url()===tripUrl.replace("/trips/","/api/trips/")&&[200,304].includes(response.status()));
  await dialog.getByRole("button",{name:"Lưu",exact:true}).click();
  await expect(page.getByText("09:30 · Cà phê E2E")).toBeVisible();
  expect([200,304]).toContain((await targeted).status());
  await page.getByRole("link",{name:"Tổng hợp & xuất"}).click();
  await expect(page.getByRole("heading",{name:"Tổng hợp & xuất chuyến đi"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Chi phí & công nợ"})).toHaveCount(0);
  const textDownload=page.waitForEvent("download");
  await page.getByRole("button",{name:"Tải lịch TXT"}).click();
  const savedText=await textDownload;
  expect(savedText.suggestedFilename()).toMatch(/lich-trinh\.txt$/);
  const itinerary=await readFile((await savedText.path())!,"utf8");
  expect(itinerary).toContain("Cà phê E2E");
  expect(itinerary).toContain("Tên địa điểm: Quán Cửa Đại");
  expect(itinerary).toContain("Địa chỉ / bản đồ: 31 Trần Quý Cáp");
  await expect(page.locator(".export-document").getByText("Quán Cửa Đại",{exact:true})).toBeVisible();
  await page.emulateMedia({media:"print"});
  await expect(page.locator("aside")).not.toBeVisible();
  await expect(page.locator(".export-document")).toBeVisible();
  await page.emulateMedia({media:"screen"});
  await page.getByRole("checkbox",{name:"Kèm chi phí và công nợ trong bản in/PDF"}).click();
  await expect(page.getByRole("heading",{name:"Chi phí & công nợ"})).toBeVisible();
  await page.getByRole("link",{name:"Quay lại lịch trình"}).click();
  await page.getByRole("link",{name:"Chuẩn bị hành lý"}).click();
  await page.getByRole("button",{name:"Thêm gợi ý theo điểm đến"}).click();
  await page.getByRole("checkbox",{name:"CCCD / hộ chiếu"}).click();
  await expect(page.getByText(/1\/12 mục đã chuẩn bị/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox",{name:"CCCD / hộ chiếu"})).toBeChecked();

  await page.getByRole("link",{name:"Thành viên",exact:true}).click();
  await page.getByRole("button",{name:"Mời bạn"}).click();
  dialog=page.getByRole("dialog");
  await dialog.getByRole("button",{name:"Tạo link mời"}).click();
  const inviteInput=dialog.locator("input[readonly]");
  await expect(inviteInput).toBeVisible();
  const invite=await inviteInput.inputValue();
  await dialog.getByRole("button",{name:"Đóng"}).click();

  const other=await browser.newContext();
  try{
    await localOnly(other);
    const member=await other.newPage();
    await member.goto(invite);
    await login(member,"minh@example.invalid");
    await expect(member).toHaveURL(/\/invite\//);
    await expect(member.getByRole("heading",{name:"Chuyến test E2E"})).toBeVisible();
    await member.getByRole("button",{name:"Tham gia"}).click();
    await expect(member).toHaveURL(/\/itinerary$/);
    await expect(member.getByText("09:30 · Cà phê E2E")).toBeVisible();
    await expect(member.getByText("Quán Cửa Đại",{exact:true})).toBeVisible();
    await expect(member.getByText("31 Trần Quý Cáp",{exact:true})).toBeVisible();
    await member.getByRole("link",{name:"Chuẩn bị hành lý"}).click();
    await expect(member.getByText("Thêm mẫu gợi ý hoặc tạo danh sách của riêng bạn.")).toBeVisible();
    await expect(member.getByRole("checkbox",{name:"CCCD / hộ chiếu"})).toHaveCount(0);
    await member.getByLabel("Tên món đồ").fill("Hành lý riêng của Minh");
    await member.getByRole("button",{name:"Thêm",exact:true}).click();
    await expect(member.getByRole("checkbox",{name:"Hành lý riêng của Minh"})).toBeVisible();
    await page.goto(tripUrl+"/checklist");
    await expect(page.getByRole("checkbox",{name:"CCCD / hộ chiếu"})).toBeChecked();
    await expect(page.getByRole("checkbox",{name:"Hành lý riêng của Minh"})).toHaveCount(0);

    // A second authenticated member can read, but not manage the trip.
    await member.goto(tripUrl+"/members");
    await expect(member.getByRole("button",{name:"Rời chuyến đi"})).toBeVisible();
    await expect(member.getByRole("button",{name:"Mời bạn"})).toHaveCount(0);
    await expect(member.getByRole("button",{name:"Xóa chuyến đi"})).toHaveCount(0);

    await page.goto(tripUrl+"/expenses");
    await page.getByRole("button",{name:"Ghi khoản chi"}).click();
    dialog=page.getByRole("dialog");
    await dialog.getByRole("textbox",{name:"Tên khoản chi"}).fill("Bữa ăn E2E");
    await dialog.getByLabel("Số tiền (₫)").fill("101");
    await expect(dialog.locator('input[name="people"]:checked')).toHaveCount(2);
    await dialog.getByRole("button",{name:"Lưu",exact:true}).click();
    await expect(page.getByText(/Bữa ăn E2E/)).toBeVisible();
    await page.getByLabel("Tìm khoản chi").fill("bua an e2e");
    await expect(page.getByText(/Bữa ăn E2E/)).toBeVisible();
    await page.getByLabel("Tìm khoản chi").fill("khong ton tai");
    await expect(page.getByText("Không tìm thấy khoản chi phù hợp.")).toBeVisible();
    await expect(page.getByText("Tổng đã chi")).toBeVisible();
    await page.getByRole("button",{name:"Xóa lọc"}).click();
    await page.goto(tripUrl+"/summary");
    const csvDownload=page.waitForEvent("download");
    await page.getByRole("button",{name:"CSV chi phí"}).click();
    const savedCsv=await csvDownload;
    expect(savedCsv.suggestedFilename()).toMatch(/chi-phi\.csv$/);
    const csv=await readFile((await savedCsv.path())!,"utf8");
    expect(csv).toContain("Bữa ăn E2E");expect(csv).toContain(",101,");
    await member.goto(tripUrl+"/expenses");
    await expect(member.getByText(/Minh → Lan · 50 ₫/)).toBeVisible();
    await expect(member.getByRole("button",{name:"Sửa",exact:true})).toHaveCount(0);
    member.once("dialog",d=>d.accept());
    await member.getByRole("button",{name:"Đã chuyển"}).click();
    await expect(member.getByText("Đã cân bằng chi phí.")).toBeVisible();

    await page.goto(tripUrl+"/members");
    await expect(page.getByText("Minh",{exact:true})).toBeVisible();
    page.once("dialog",d=>d.accept());
    await page.getByRole("button",{name:"Gỡ",exact:true}).click();
    await expect(page.getByText("Minh",{exact:true})).toHaveCount(0);
    await member.reload();
    await expect(member.getByText(/không còn tồn tại hoặc bạn không có quyền/)).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByRole("heading",{name:"Thêm ViVu vào màn hình chính"})).toBeVisible();
    await page.getByRole("button",{name:"Tài khoản",exact:true}).click();
    await page.getByRole("button",{name:"Đăng xuất"}).click();
    await expect(page).toHaveURL(/\/login/);
  }finally{await other.close();}
});
