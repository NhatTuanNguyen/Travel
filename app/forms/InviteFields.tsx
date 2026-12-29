import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Link2, ShieldAlert } from "lucide-react";
import { db, api } from "../lib/storage";
import type { Run } from "../hooks/useTravel";

export function InviteFields({
  id,
  user,
  run,
  close,
}: {
  id: string;
  user: string;
  run: Run;
  close: () => void;
}) {
  const [link, setLink] = useState(""),
    [notice, setNotice] = useState("");
  const field = useRef<HTMLInputElement>(null);
  if (!db)
    return (
      <p>Chế độ dùng thử lưu trên máy. Kết nối Supabase để mời bạn qua link.</p>
    );
  return (
    <>
      <p className="invite-description">
        Link có hiệu lực 7 ngày. Tạo link mới sẽ thu hồi link trước.
      </p>
      <button
        type="button"
        onClick={() =>
          run(async () => {
            setNotice("");
            setLink(
              location.origin +
                "/invite/" +
                (await api("invite", { id }, user)),
            );
          })
        }
      >
        <Link2 /> Tạo link mời
      </button>
      {link && (
        <div className="invite-qr">
          <QRCodeSVG value={link} size={164} />
          <p>Quét QR hoặc gửi link này cho bạn bè.</p>
          <label>
            Link mời
            <input
              ref={field}
              readOnly
              value={link}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button
            className="light"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setNotice("Đã sao chép link.");
              } catch {
                field.current?.focus();
                field.current?.select();
                setNotice("Hãy sao chép link đã được chọn.");
              }
            }}
          >
            <Copy /> Sao chép link
          </button>
          {notice && <small role="status">{notice}</small>}
        </div>
      )}
      <button
        type="button"
        className="danger-button"
        onClick={() => {
          if (!confirm("Thu hồi link mời hiện tại?")) return;
          void run(async () => {
            await api("revoke", { id }, user);
            setLink("");
            close();
          });
        }}
      >
        <ShieldAlert /> Thu hồi link
      </button>
    </>
  );
}
