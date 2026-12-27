// Only navigate to known ViVu paths. Never accept absolute URLs or encoded
// slashes, credentials, query parameters or arbitrary callback destinations.
export function safeReturnTo(input?: string | null): string {
  if (typeof input !== "string" || input.length > 250) return "/trips";
  if (/^\/(?:trips(?:\/[A-Za-z0-9_-]+(?:\/(?:today|itinerary|expenses|members|album|pose|checklist|summary))?)?|invite\/[A-Za-z0-9_-]+|profile|settings)$/.test(input))
    return input;
  return "/trips";
}

export function loginPath(next?: string | null, error?: string) {
  const query = new URLSearchParams({ next: safeReturnTo(next) });
  if (error) query.set("error", error);
  return "/login?" + query.toString();
}

export function authErrorMessage(error: { code?: string; status?: number; message?: string }) {
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit" || error.status === 429)
    return "Bạn đã đạt giới hạn gửi mã. Nếu dùng email mặc định của Supabase, hãy đợi khoảng 1 giờ hoặc đăng nhập Google.";
  if (error.code === "otp_expired" || error.code === "invalid_token")
    return "Mã không hợp lệ hoặc đã hết hạn. Hãy kiểm tra mã hoặc yêu cầu mã mới.";
  if (error.code === "email_address_not_authorized")
    return "Email này chưa được phép gửi mã. Hãy sử dụng email quản trị viên Supabase trong môi trường thử nghiệm.";
  if (error.code === "provider_disabled" || error.code === "validation_failed")
    return "Phương thức đăng nhập chưa được cấu hình hoặc dữ liệu chưa hợp lệ.";
  return "Không thể hoàn tất đăng nhập. Vui lòng thử lại.";
}

export const OTP_RESEND_SECONDS = 60;
export const avatars = ["🌿", "✈️", "⛰️", "🌊", "🏕️", "🌞"] as const;
export function profileName(metadata: Record<string, unknown>, email?: string | null) {
  for (const key of ["display_name", "full_name", "name"]) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 80);
  }
  return email?.split("@")[0] || "Bạn";
}
export function profileAvatar(metadata: Record<string, unknown>) {
  return avatars.find(avatar => avatar === metadata.vivu_avatar) ?? "";
}
