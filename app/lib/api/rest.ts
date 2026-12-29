import type { Trip, Activity, Expense, Payment } from "../../model";
import { validCustomShares } from "../expense-split.mjs";
import { ACTIVITY_PLACE_NAME_MAX } from "../activity-location.mjs";

export class ApiError extends Error {
  status:number;
  constructor(status: number, message: string) { super(message); this.status=status; }
}
type RecordValue = Record<string, unknown>;
type Rpc = (operation: string, payload: RecordValue) => Promise<unknown>;
export type RestContext = {
  user: { id: string; name: string };
  rpc: Rpc;
  balances: (trip: Trip) => Payment[];
  validateMoney: (trip: Trip)=>boolean;
};
export type RestInput = {
  method: string; path: string[]; query: URLSearchParams; body?: unknown; ifMatch?: string | null;
};
type Result = { data: unknown; status?: number; version?: number };
const fail = (status: number, message: string): never => { throw new ApiError(status, message); };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const itemPattern = /^[A-Za-z0-9_-]{1,100}$/;
function uuid(value: unknown) {
  if (typeof value !== "string" || !uuidPattern.test(value)) return fail(400, "ID không hợp lệ.");
  return value.toLowerCase();
}
function itemId(value: unknown) {
  if (typeof value !== "string" || !itemPattern.test(value)) return fail(400, "ID mục không hợp lệ.");
  return value;
}
function record(value: unknown): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail(400, "Dữ liệu JSON không hợp lệ.");
  return value as RecordValue;
}
function text(value: unknown, max: number, required = false): string {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) return fail(400, "Kiểm tra nội dung nhập.");
  return value.trim();
}
function guestNames(value:unknown, optional=false) {
  if(value === undefined && optional) return [];
  if(!Array.isArray(value) || value.length<1 || value.length>199) return fail(400,"Danh sách thành viên không hợp lệ.");
  return value.map(name=>text(name,60,true));
}
function date(value: unknown): string {
  const v = text(value, 10, true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0,10) !== v)
    return fail(400, "Ngày không hợp lệ.");
  return v;
}
function integer(value: unknown, min = 0) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) return fail(400, "Số tiền không hợp lệ.");
  return value;
}
function optionalId(value: unknown) {
  return value === undefined ? crypto.randomUUID() : uuid(value);
}
function version(input: RestInput, trip: Trip) {
  if (!input.ifMatch) fail(428, "Cần gửi If-Match với phiên bản chuyến đi.");
  if (input.ifMatch !== '"' + trip.version + '"') fail(409, "Dữ liệu đã thay đổi. Hãy tải lại trang.");
}
function owner(trip: Trip, ctx: RestContext) {
  if (trip.owner !== ctx.user.id) fail(403, "Chỉ chủ chuyến được quản lý.");
}
function tripFields(body: RecordValue, previous?: Trip) {
  const value = { ...previous, ...body };
  const start = date(value.start), end = date(value.end);
  if (end < start || Date.parse(end) - Date.parse(start) > 365 * 86400000) fail(400, "Chọn khoảng thời gian từ 1 đến 366 ngày.");
  if (previous?.events.some(e=> e.date < start || e.date > end)) fail(400, "Có hoạt động ngoài thời gian chuyến đi.");
  return {
    name: text(value.name, 90, true), place: text(value.place ?? "", 120),
    start, end, cover: text(value.cover ?? "", 50), budget: integer(value.budget ?? 0),
  };
}
function activityFields(body: RecordValue, trip: Trip, id: string, old?: Activity): Activity {
  const v = { ...old, ...body };
  const day=date(v.date), time=text(v.time ?? "", 5);
  if (day<trip.start || day>trip.end || (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) fail(400,"Ngày giờ hoạt động không hợp lệ.");
  const placeName = v.placeName === undefined ? undefined : text(v.placeName ?? "", ACTIVITY_PLACE_NAME_MAX);
  return { id, name:text(v.name,90,true), date:day, time,
    ...(placeName === undefined ? {} : { placeName }),
    place:text(v.place??"",200), note:text(v.note??"",2000) };
}
function expenseFields(body: RecordValue, trip: Trip, id: string, user: string, old?: Expense): Expense {
  const v={...old,...body};
  const people=v.people;
  if (!Array.isArray(people) || !people.length || people.length>200 || new Set(people).size!==people.length) return fail(400,"Chọn người chia hợp lệ, không trùng lặp.");
  const eligible=(id:unknown, historical:boolean)=>typeof id==="string" && trip.members.some(m=>m.id===id && (!m.removed || historical));
  if (!eligible(v.payer,v.payer===old?.payer)||people.some(p=>!eligible(p,old?.people.includes(p)??false))) fail(400,"Người trả hoặc người chia không hợp lệ.");
  const amount=integer(v.amount,1);
  // If a partial PATCH omits shares, preserve the mapping by member identity;
  // changing a manual split's membership requires explicit new shares/null.
  let shares=v.shares;
  if (old?.shares != null && !Object.hasOwn(body,"shares")) {
    if (people.length!==old.people.length || people.some(p=>!old.people.includes(p)))
      fail(400,"Hãy nhập lại số tiền chia riêng khi thay đổi người chia.");
    const byMember=new Map(old.people.map((id,index)=>[id,old.shares![index]]));
    shares=people.map(p=>byMember.get(p));
  }
  if (!validCustomShares(shares,amount,people)) fail(400,"Tổng tiền chia riêng phải bằng số tiền khoản chi (số nguyên VND không âm).");
  return {id,name:text(v.name,90,true),date:date(v.date),amount,payer:v.payer as string,people:people as string[],
    ...(shares === undefined ? {} : {shares:shares as number[]|null}),
    category:text(v.category??"Khác",80),author:old?.author??user};
}
async function getTrip(ctx: RestContext, id: string):Promise<Trip> {
  const result = await ctx.rpc("get", {id});
  if (!result || typeof result!=="object") return fail(404,"Không tìm thấy chuyến đi.");
  return result as Trip;
}
async function save(ctx:RestContext,input:RestInput,trip:Trip,next:Trip):Promise<Result> {
  version(input,trip);
  if(!ctx.validateMoney(next))return fail(400,"Tổng tiền chuyến đi vượt giới hạn số nguyên an toàn.");
  await ctx.rpc("save",next as unknown as RecordValue);
  const updated={...next,version:trip.version+1};
  return {data:updated,version:updated.version};
}

export async function handleRest(ctx: RestContext,input:RestInput):Promise<Result> {
  const {method,path,query}=input;
  const [root,id,resource,item,extra]=path;
  const body=()=>record(input.body);
  if(root==="trips" && path.length===1){
    if(method==="GET"){
      const data=await ctx.rpc("list",{});
      if(!Array.isArray(data)) return fail(502,"Phản hồi danh sách không hợp lệ.");
      const q=query.get("q")?.trim().toLocaleLowerCase("vi");
      const filtered=q?data.filter((t:Trip)=>(t.name+" "+t.place).toLocaleLowerCase("vi").includes(q)):data;
      return {data:filtered};
    }
    if(method==="POST"){
      const b=body(), tripId=optionalId(b.id);
      const trip:Trip={...tripFields(b),id:tripId,owner:ctx.user.id,members:[{id:ctx.user.id,name:ctx.user.name.slice(0,60)}],events:[],expenses:[],payments:[],version:0};
      const guests=guestNames(b.guestNames,true);
      if(guests.length) {
        const created=await ctx.rpc("member_create",{...trip,guestNames:guests});
        return {data:created,status:201,version:0};
      }
      await ctx.rpc("create",trip as unknown as RecordValue);
      return {data:trip,status:201,version:0};
    }
    return fail(405,"Phương thức không được hỗ trợ.");
  }
  if(root==="invites" && (path.length===2||path.length===3)){
    const token=uuid(id);
    if(path.length===2&&method==="GET")return {data:await ctx.rpc("member_preview",{token})};
    if(path.length===3&&resource==="accept"&&method==="POST") {
      const b=body();
      const member=b.member===undefined?undefined:itemId(b.member);
      if(member && !/^guest_[0-9a-f-]{36}$/.test(member))return fail(400,"Thành viên không hợp lệ.");
      return {data:await ctx.rpc("member_join",{token,name:ctx.user.name.slice(0,60),...(member?{member}:{})})};
    }
    return fail(405,"Phương thức không được hỗ trợ.");
  }
  if(root==="activities"||root==="expenses"){
    if(path.length!==2 || !["PATCH","DELETE"].includes(method))return fail(405,"Phương thức không được hỗ trợ.");
    const trip=await getTrip(ctx,uuid(query.get("tripId")));
    version(input,trip);
    const key=itemId(id);
    if(root==="activities"){
      const old=trip.events.find(e=>e.id===key);
      if(!old)return fail(404,"Không tìm thấy hoạt động.");
      const events=method==="DELETE"?trip.events.filter(e=>e.id!==key):trip.events.map(e=>e.id===key?activityFields(body(),trip,key,old):e);
      return save(ctx,input,trip,{...trip,events});
    }
    const old=trip.expenses.find(e=>e.id===key);
    if(!old)return fail(404,"Không tìm thấy khoản chi.");
    if(old.author!==ctx.user.id&&trip.owner!==ctx.user.id)return fail(403,"Bạn không có quyền sửa khoản chi này.");
    const expenses=method==="DELETE"?trip.expenses.filter(e=>e.id!==key):trip.expenses.map(e=>e.id===key?expenseFields(body(),trip,key,ctx.user.id,old):e);
    return save(ctx,input,trip,{...trip,expenses});
  }
  if(root!=="trips"||!id||extra||path.length>4)return fail(404,"API không tồn tại.");
  const trip=await getTrip(ctx,uuid(id));
  const read=(data:unknown):Result=>({data,version:trip.version});
  if(path.length===2){
    if(method==="GET")return read(trip);
    if(method==="PATCH"){owner(trip,ctx);return save(ctx,input,trip,{...trip,...tripFields(body(),trip)});}
    if(method==="DELETE"){owner(trip,ctx);version(input,trip);await ctx.rpc("delete",{id:trip.id,version:trip.version});return {data:null,status:200};}
    return fail(405,"Phương thức không được hỗ trợ.");
  }
  if(path.length===3){
    if(resource==="activities"){
      if(method==="GET")return read(trip.events);
      if(method==="POST"){
        version(input,trip);const b=body(),key=optionalId(b.id);
        if(trip.events.some(e=>e.id===key))return fail(409,"Hoạt động đã tồn tại.");
        const result=await save(ctx,input,trip,{...trip,events:[...trip.events,activityFields(b,trip,key)]});return {...result,status:201};
      }
    }
    if(resource==="expenses"){
      if(method==="GET")return read(trip.expenses);
      if(method==="POST"){
        version(input,trip);const b=body(),key=optionalId(b.id);
        if(trip.expenses.some(e=>e.id===key))return fail(409,"Khoản chi đã tồn tại.");
        const result=await save(ctx,input,trip,{...trip,expenses:[...trip.expenses,expenseFields(b,trip,key,ctx.user.id)]});return {...result,status:201};
      }
    }
    if(resource==="balances" && method==="GET")return read(ctx.balances(trip));
    if(resource==="settlements" && method==="POST"){
      version(input,trip);
      const b=body(),from=itemId(b.from),to=itemId(b.to),amount=integer(b.amount,1);
      if(ctx.user.id!==from && trip.owner!==ctx.user.id)return fail(403,"Chỉ người trả hoặc chủ chuyến được ghi nhận thanh toán.");
      const debt=ctx.balances(trip).find(p=>p.from===from&&p.to===to);
      if(!debt||amount>debt.amount)return fail(400,"Khoản thanh toán vượt quá công nợ hiện tại.");
      const result=await save(ctx,input,trip,{...trip,payments:[...trip.payments,{from,to,amount}]});return {...result,status:201};
    }
    if(resource==="members" && method==="GET")return read(trip.members);
    if(resource==="members" && method==="POST"){
      owner(trip,ctx);version(input,trip);
      const names=guestNames(body().guestNames);
      if(trip.members.length+names.length>200)return fail(400,"Tối đa 200 thành viên.");
      const updated=await ctx.rpc("member_add",{id:trip.id,version:trip.version,guestNames:names});
      return {data:updated,status:201,version:trip.version+1};
    }
    if(resource==="invites" && method==="POST"){owner(trip,ctx);return {data:await ctx.rpc("invite",{id:trip.id}),status:201};}
  }
  if(path.length===4 && method==="DELETE"){
    if(resource==="members"){
      if(item==="me"){
        if(trip.owner===ctx.user.id)return fail(403,"Chủ chuyến không thể rời chuyến.");
        await ctx.rpc("leave",{id:trip.id});
        return {data:null};
      }
      owner(trip,ctx);
      const member=itemId(item);
      if(member===trip.owner)return fail(400,"Không thể gỡ chủ chuyến.");
      if(!trip.members.some(m=>m.id===member&&!m.removed))return fail(404,"Không tìm thấy thành viên.");
      await ctx.rpc("remove",{id:trip.id,member});
      return {data:null};
    }
    if(resource==="invites"){
      owner(trip,ctx);
      await ctx.rpc("revoke",{id:trip.id,...(item==="current"?{}:{token:uuid(item)})});
      return {data:null};
    }
  }
  return fail(405,"Phương thức không được hỗ trợ.");
}
