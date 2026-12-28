import { TravelLink as Link } from "../components/TravelLink";
import {InstallHint} from "../components/InstallHint";
import { db } from "../lib/storage";
import { avatars } from "../lib/supabase/auth-flow";
import type { Run } from "../hooks/useTravel";

export function Profile({ name, email, avatar, run, busy, settings }: {
  name: string; email: string; avatar: string; run: Run; busy: boolean; settings?: boolean;
}) {
  if (!db) return <section className="account-page"><h1>Chế độ demo</h1><p>Hồ sơ chỉ có khi kết nối Supabase.</p>{settings&&<InstallHint/>}<Link href="/trips">Quay lại</Link></section>;
  return <section className="account-page">
    <h1>{settings ? "Cài đặt tài khoản" : "Hồ sơ của bạn"}</h1>
    <p>{email}</p>
    {settings ? <>
      <p>ViVu dùng phiên đăng nhập riêng trên mỗi thiết bị. Bạn có thể đăng xuất ở thanh bên.</p>
      <Link href="/profile" className="button">Chỉnh sửa hồ sơ</Link><InstallHint/>
    </> :
      <form className="auth-card" onSubmit={e => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        void run(async () => {
          const displayName = String(form.get("name")).trim();
          const selected = String(form.get("avatar"));
          if (!displayName || displayName.length > 80) throw Error("Tên hiển thị cần từ 1 đến 80 ký tự.");
          if (selected && !avatars.some(a => a === selected)) throw Error("Avatar không hợp lệ.");
          const { error } = await db!.auth.updateUser({ data: { display_name: displayName, vivu_avatar: selected } });
          if (error) throw Error("Không thể cập nhật hồ sơ.");
          // run() already revalidates the authenticated profile in the background.
        });
      }}>
        <label>Tên hiển thị<input name="name" defaultValue={name} required maxLength={80} /></label>
        <label>Avatar<select name="avatar" defaultValue={avatar}>
          <option value="">Chữ cái đầu tiên</option>
          {avatars.map(a => <option key={a} value={a}>{a}</option>)}
        </select></label>
        <button disabled={busy}>Lưu hồ sơ</button>
        <Link href="/trips">Quay lại chuyến đi</Link>
      </form>}
  </section>;
}
