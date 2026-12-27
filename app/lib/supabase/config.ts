export type SupabaseConfiguration =
  | { mode: "demo" }
  | { mode: "invalid"; message: string }
  | { mode: "live"; url: string; key: string };
export type LiveConfiguration = Extract<SupabaseConfiguration, { mode: "live" }>;

function isPublicKey(key: string) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  // Support legacy anon JWTs, never service_role or sb_secret_ credentials.
  try {
    const segments = key.split(".");
    if (segments.length !== 3) return false;
    const payload = JSON.parse(atob(segments[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "anon";
  } catch {
    return false;
  }
}

export function readSupabaseConfig(
  url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
): SupabaseConfiguration {
  const cleanUrl = url?.trim();
  const cleanKey = key?.trim();
  if (!cleanUrl && !cleanKey) return { mode: "demo" };
  if (!cleanUrl || !cleanKey)
    return { mode: "invalid", message: "Cần cấu hình cả Supabase URL và publishable key." };

  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return { mode: "invalid", message: "Supabase URL không hợp lệ." };
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (
    (parsed.protocol !== "https:" && !(loopback && parsed.protocol === "http:")) ||
    parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/"
  ) return { mode: "invalid", message: "Dùng Supabase project URL HTTPS hoặc localhost HTTP." };
  if (!isPublicKey(cleanKey))
    return { mode: "invalid", message: "Chỉ dùng Supabase publishable/anon key, không dùng secret key." };

  return { mode: "live", url: parsed.origin, key: cleanKey };
}
