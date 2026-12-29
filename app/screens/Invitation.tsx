import { useState } from "react";
import { Users, Link2Off } from "lucide-react";
import { useRouter } from "next/navigation";
import { TravelLink } from "../components/TravelLink";
import { api, db, type InvitePreview } from "../lib/storage";
import type { Run } from "../hooks/useTravel";
export function Invitation({
  preview,
  run,
  id,
  who,
  user,
  busy,
}: {
  preview?: InvitePreview;
  run: Run;
  id: string;
  who: string;
  user: string;
  busy: boolean;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState("");
  const guests = preview?.guests ?? [];
  const needsChoice = guests.length > 0 && !preview?.alreadyMember;
  if (!preview)
    return (
      <section className="invite-card">
        <span className="invite-icon">
          <Link2Off />
        </span>
        <h1>{db ? "Lời mời không còn hiệu lực" : "Chưa thể tham gia"}</h1>
        <p>
          {db
            ? "Lời mời đã hết hạn hoặc bị thu hồi. Hãy nhờ chủ chuyến đi gửi link mới."
            : "Cần kết nối Supabase để tham gia."}
        </p>
        <TravelLink className="button light" href="/trips">
          Về chuyến đi của tôi
        </TravelLink>
      </section>
    );
  return (
    <section className="invite-card">
      <span className="invite-icon">
        <Users />
      </span>
      <small>Lời mời tham gia chuyến đi</small>
      <h1>{preview?.name || "Lời mời"}</h1>
      {preview && (
        <>
          <p>{preview.host} mời bạn cùng tham gia</p>
          {needsChoice && (
            <fieldset className="guest-members-fields">
              <legend>Bạn muốn tham gia bằng cách nào?</legend>
              <p>
                Chỉ chọn tên của chính bạn. Lịch sử chi phí và thanh toán của
                thành viên được liên kết với tài khoản này.
              </p>
              {guests.map((guest) => (
                <label key={guest.id}>
                  <input
                    type="radio"
                    name="memberChoice"
                    value={guest.id}
                    checked={choice === guest.id}
                    onChange={() => setChoice(guest.id)}
                  />
                  Liên kết với {guest.name}
                </label>
              ))}
              <label>
                <input
                  type="radio"
                  name="memberChoice"
                  value="new"
                  checked={choice === "new"}
                  onChange={() => setChoice("new")}
                />{" "}
                Tạo thành viên mới
              </label>
            </fieldset>
          )}
          <button
            disabled={
              busy ||
              (needsChoice &&
                (!choice ||
                  (choice !== "new" && !guests.some((g) => g.id === choice))))
            }
            onClick={() =>
              run(async () => {
                router.push(
                  "/trips/" +
                    (await api(
                      "join",
                      {
                        token: id,
                        name: who,
                        ...(needsChoice && choice !== "new"
                          ? { member: choice }
                          : {}),
                      },
                      user,
                    )) +
                    "/itinerary",
                );
              })
            }
          >
            {busy
              ? "Đang tham gia…"
              : preview.alreadyMember
                ? "Mở chuyến đi"
                : "Tham gia"}
          </button>
        </>
      )}
    </section>
  );
}
