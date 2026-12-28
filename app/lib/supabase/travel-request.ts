import type { Json } from "./database.types";

export const travelOperations = [
  "invite", "join", "list", "preview", "create", "save", "revoke", "remove",
] as const;
export type TravelOperation = (typeof travelOperations)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readBearerToken(header: string | null) {
  const match = /^Bearer ([^\s]+)$/i.exec(header ?? "");
  if (!match || ["undefined", "null"].includes(match[1].toLowerCase())) return null;
  return match[1];
}

export function parseTravelRequest(value: unknown): {
  op: TravelOperation;
  payload: { [key: string]: Json | undefined };
} | null {
  if (!isRecord(value) || typeof value.op !== "string" ||
      !travelOperations.includes(value.op as TravelOperation) ||
      !isRecord(value.payload)) return null;
  return {
    op: value.op as TravelOperation,
    // Called only with request.json(), which supplies JSON-compatible values.
    payload: value.payload as { [key: string]: Json | undefined },
  };
}

export function rpcErrorStatus(status: number) {
  if (status === 401 || status === 403) return status;
  if (status === 0 || status >= 500) return 503;
  return 400;
}

// Map database/network failures without exposing table names, query internals
// or the difference between someone else's inaccessible trip and a missing one.
export function rpcPublicError(status:number,error:{code?:string;message?:string}) {
  const message=error.message??"";
  if(status===401)return {status:401,message:"Phiên đăng nhập không hợp lệ."};
  if(status===429||error.code==="PT429")return {status:429,message:"Quá nhiều yêu cầu. Vui lòng thử lại sau."};
  if(status===403||error.code==="42501"||/không có quyền|Chỉ chủ chuyến|không được sửa/.test(message))
    return {status:403,message:"Bạn không có quyền thực hiện thao tác."};
  if(error.code==="40001"||error.code==="23505"||/Dữ liệu đã thay đổi/.test(message))
    return {status:409,message:"Dữ liệu đã thay đổi hoặc đã tồn tại. Hãy tải lại trang."};
  if(/Link đã hết hạn/.test(message))
    return {status:404,message:"Link đã hết hạn hoặc bị thu hồi."};
  if(error.code==="P0002")return {status:404,message:"Không tìm thấy mục yêu cầu."};
  if(status===0||status>=500)return {status:503,message:"Không thể kết nối Supabase. Vui lòng thử lại."};
  if(/Tổng tiền chuyến đi vượt giới hạn/.test(message))return {status:400,message:"Tổng tiền chuyến đi vượt giới hạn số nguyên an toàn."};
  if(/Album còn ảnh/.test(message))return {status:409,message:"Album còn ảnh. Hãy xóa ảnh qua Album trước khi xóa chuyến."};
  if(/thanh toán|công nợ/.test(message))return {status:400,message:"Khoản thanh toán hoặc công nợ không hợp lệ."};
  return {status:400,message:"Dữ liệu hoặc thao tác không hợp lệ."};
}
