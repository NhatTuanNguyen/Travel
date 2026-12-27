import { createClient } from "@supabase/supabase-js";
export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const authorization = request.headers.get("Authorization");
  if (!url || !key || !authorization)
    return Response.json({ error: "Cần đăng nhập" }, { status: 401 });
  const db = createClient(url, key, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { op, payload } = await request.json();
  const { data, error } = await db.rpc("travel", { op, payload });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ data });
}
