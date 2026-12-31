// Only navigate to known ViVu paths. Never accept absolute URLs or encoded
// slashes, credentials, query parameters or arbitrary callback destinations.
export function safeReturnTo(input?: string | null): string {
  if (typeof input === "string" && /^\/admin\/(?:users|trips|settings|youtube)$/.test(input)) return input;
  if (typeof input !== "string" || input.length > 250) return "/trips";
  if (/^\/(?:trips(?:\/[A-Za-z0-9_-]+(?:\/(?:today|itinerary|expenses|members|album|pose|checklist|summary))?)?|demo-trip\/dalat\/(?:today|itinerary|expenses|members|album|checklist|summary)|invite\/[A-Za-z0-9_-]+|profile|settings|feedback|admin(?:\/(?:feedback|demo-trips))?)$/.test(input))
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
  if (error.status === 0 || (error.status !== undefined && error.status >= 500))
    return "Kết nối bị gián đoạn. Chưa thể xác nhận kết quả yêu cầu. Hãy kiểm tra kết nối và email trước khi thử lại.";
  if (error.code === "otp_expired" || error.code === "invalid_token")
    return "Mã không hợp lệ hoặc đã hết hạn. Hãy kiểm tra mã hoặc yêu cầu mã mới.";
  if (error.code === "email_address_not_authorized")
    return "Email này chưa được phép gửi mã. Hãy sử dụng email quản trị viên Supabase trong môi trường thử nghiệm.";
  if (error.code === "provider_disabled" || error.code === "validation_failed")
    return "Phương thức đăng nhập chưa được cấu hình hoặc dữ liệu chưa hợp lệ.";
  return "Không thể hoàn tất đăng nhập. Vui lòng thử lại.";
}

// Recovery is intentionally not an arbitrary post-login redirect destination.
export function resetPasswordPath(next?: string | null) {
  return "/reset-password?" + new URLSearchParams({ next: safeReturnTo(next) }).toString();
}

type AuthFailure = { code?: string; status?: number; message?: string };

// Native sign-up and recovery responses must never reveal that an account exists.
export function emailVerificationAccepted(error: AuthFailure) {
  return error.code === "user_already_exists" || error.code === "email_exists" ||
    error.code === "user_not_found" || error.code === "email_not_found" ||
    error.code === "identity_already_exists";
}

export function validNewPassword(password: string) {
  return password.length >= 8 && password.length <= 256;
}

export function passwordAuthErrorMessage(
  error: AuthFailure,
  action: "signin" | "signup" | "reset",
) {
  if (error.code === "over_email_send_rate_limit")
    return authErrorMessage(error);
  if (error.code === "over_request_rate_limit" || error.status === 429)
    return "Bạn đã thực hiện quá nhiều yêu cầu. Vui lòng thử lại sau.";
  if (error.status === 0 || (error.status !== undefined && error.status >= 500)) {
    if (action === "reset")
      return "Kết nối bị gián đoạn. Chưa thể xác nhận mật khẩu đã đổi. Hãy thử đăng nhập bằng mật khẩu mới hoặc yêu cầu mã đặt lại mới.";
    if (action === "signup") return authErrorMessage(error);
    return "Kết nối đăng nhập bị gián đoạn. Chưa thể xác nhận kết quả, vui lòng thử lại.";
  }
  if (action === "signin")
    return "Email hoặc mật khẩu không đúng, hoặc tài khoản chưa được xác nhận.";
  if (error.code === "weak_password" || error.code === "validation_failed")
    return "Mật khẩu không đáp ứng yêu cầu bảo mật. Hãy dùng mật khẩu dài và khó đoán hơn.";
  if (error.code === "same_password")
    return "Mật khẩu mới phải khác mật khẩu cũ.";
  if (error.code === "reauthentication_needed" || error.code === "reauthentication_not_valid" ||
      error.code === "session_not_found" || error.status === 401)
    return "Phiên xác nhận không còn hiệu lực. Hãy yêu cầu mã đặt lại mới.";
  if (error.code === "email_address_not_authorized")
    return authErrorMessage(error);
  return action === "signup"
    ? "Không thể hoàn tất đăng ký. Vui lòng thử lại."
    : "Không thể đổi mật khẩu. Vui lòng thử lại.";
}

export const OTP_RESEND_SECONDS = 60;
export function otpCooldownDeadline(seconds: number, now = Date.now()) {
  return now + seconds * 1000;
}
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
