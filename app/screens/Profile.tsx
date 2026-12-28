import { useState } from "react";
import { ArrowLeft, UserRound, ChevronRight, CheckCircle2 } from "lucide-react";
import { TravelLink as Link } from "../components/TravelLink";
import { InstallHint } from "../components/InstallHint";
import { Face } from "../components/TripVisuals";
import { db } from "../lib/storage";
import { avatars } from "../lib/supabase/auth-flow";
import type { Run } from "../hooks/useTravel";

export function Profile({
  name,
  email,
  avatar,
  run,
  busy,
  settings,
}: {
  name: string;
  email: string;
  avatar: string;
  run: Run;
  busy: boolean;
  settings?: boolean;
}) {
  const [notice, setNotice] = useState(false);
  return (
    <article className="account-page">
      <Link className="back-link" href="/trips">
        <ArrowLeft /> Tất cả chuyến đi
      </Link>
      <h1>
        {!db ? "Chế độ demo" : settings ? "Cài đặt tài khoản" : "Hồ sơ của bạn"}
      </h1>
      {!db ? (
        <section className="settings-card">
          <p>Hồ sơ chỉ có khi kết nối Supabase.</p>
        </section>
      ) : (
        <>
          <section className="account-identity-card">
            {avatar ? (
              <span className="face account-avatar">{avatar}</span>
            ) : (
              <Face member={{ id: name, name }} />
            )}
            <div>
              <h3>{name}</h3>
              <p>{email}</p>
            </div>
          </section>
          {settings ? (
            <section className="settings-list">
              <h2>Cá nhân</h2>
              <Link href="/profile" className="settings-row">
                <UserRound />
                <div>
                  <b>Chỉnh sửa hồ sơ</b>
                  <small>Đổi tên hiển thị và avatar</small>
                </div>
                <ChevronRight />
              </Link>
              <p>
                Đăng xuất trong menu tài khoản. Phiên đăng nhập riêng trên từng
                thiết bị.
              </p>
            </section>
          ) : (
            <form
              className="profile-form"
              onChange={() => setNotice(false)}
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void run(async () => {
                  setNotice(false);
                  const displayName = String(form.get("name")).trim(),
                    selected = String(form.get("avatar"));
                  if (!displayName || displayName.length > 80)
                    throw Error("Tên hiển thị cần từ 1 đến 80 ký tự.");
                  if (selected && !avatars.some((a) => a === selected))
                    throw Error("Avatar không hợp lệ.");
                  const { error } = await db!.auth.updateUser({
                    data: { display_name: displayName, vivu_avatar: selected },
                  });
                  if (error) throw Error("Không thể cập nhật hồ sơ.");
                  setNotice(true);
                });
              }}
            >
              <h2>Thông tin cá nhân</h2>
              <label>
                Tên hiển thị
                <input
                  name="name"
                  defaultValue={name}
                  required
                  maxLength={80}
                />
              </label>
              <label>
                Avatar
                <select name="avatar" defaultValue={avatar}>
                  <option value="">Chữ cái đầu tiên</option>
                  {avatars.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy}>
                {busy ? "Đang lưu…" : "Lưu hồ sơ"}
              </button>
              {notice && (
                <p className="positive-state" role="status">
                  <CheckCircle2 /> Đã lưu hồ sơ.
                </p>
              )}
            </form>
          )}
        </>
      )}
      {settings && <InstallHint />}
    </article>
  );
}
