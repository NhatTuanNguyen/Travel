import { ApiError, handleRest } from "../../lib/api/rest";
import { readSupabaseConfig } from "../../lib/supabase/config";
import { createBearerClient } from "../../lib/supabase/server";
import { readBearerToken } from "../../lib/supabase/travel-request";
import { profileName } from "../../lib/supabase/auth-flow";
import { balances } from "../../model";
import type { Json } from "../../lib/supabase/database.types";

const json=(body:object,status=200,version?:number)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store",...(version===undefined?{}:{ETag:'"'+version+'"'})}});
function rpcError(error:{code?:string;message?:string}, status:number){
  const message=error.message??"";
  if(status===401)return new ApiError(401,"Cần đăng nhập lại.");
  if(status===403||error.code==="42501"||/không có quyền|Chỉ chủ chuyến|không được sửa/.test(message))return new ApiError(403,"Bạn không có quyền truy cập.");
  if(error.code==="40001"||error.code==="23505"||/Dữ liệu đã thay đổi/.test(message))return new ApiError(409,"Dữ liệu đã thay đổi hoặc đã tồn tại. Hãy tải lại trang.");
  if(error.code==="P0002"||/Link đã hết hạn/.test(message))return new ApiError(404,"Link đã hết hạn hoặc bị thu hồi.");
  if(status===0||status>=500)return new ApiError(503,"Không thể kết nối Supabase.");
  return new ApiError(400,"Dữ liệu hoặc thao tác không hợp lệ.");
}
type Ctx={params:Promise<{resource:string[]}>};
async function route(request:Request,{params}:Ctx){
  const config=readSupabaseConfig();
  if(config.mode!=="live")return json({error:"Supabase chưa được cấu hình."},503);
  const token=readBearerToken(request.headers.get("Authorization"));
  if(!token)return json({error:"Cần đăng nhập."},401);
  try{
    const db=createBearerClient(config,token);
    const {data,error}=await db.auth.getUser(token);
    if(error && (error.status===0||error.status>=500))return json({error:"Không thể kết nối Supabase Auth."},503);
    if(error||!data.user)return json({error:"Phiên đăng nhập không hợp lệ."},401);
    let body:unknown;
    if(["POST","PATCH"].includes(request.method)){
      if(Number(request.headers.get("content-length")??0)>100000)return json({error:"Dữ liệu quá lớn."},413);
      const raw=await request.text();
      if(raw.length>100000)return json({error:"Dữ liệu quá lớn."},413);
      try{body=raw?JSON.parse(raw):{};}catch{return json({error:"Dữ liệu JSON không hợp lệ."},400);}
    }
    const result=await handleRest({
      user:{id:data.user.id,name:profileName(data.user.user_metadata,data.user.email)},
      balances,
      rpc:async(op,payload)=>{
        const r=await db.rpc("travel",{op,payload:payload as Json});
        if(r.error)throw rpcError(r.error,r.status);
        return r.data;
      }
    },{method:request.method,path:(await params).resource,query:new URL(request.url).searchParams,ifMatch:request.headers.get("If-Match"),body});
    return json({data:result.data},result.status??200,result.version);
  }catch(error){
    return error instanceof ApiError?json({error:error.message},error.status):json({error:"Không thể xử lý yêu cầu."},503);
  }
}
export const GET=route;
export const POST=route;
export const PATCH=route;
export const DELETE=route;
