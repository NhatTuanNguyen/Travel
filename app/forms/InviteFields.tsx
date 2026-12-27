import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { db, api } from "../lib/storage";
import type { Run } from "../hooks/useTravel";
export function InviteFields({
  id,
  run,
  close,
}: {
  id: string;
  run: Run;
  close: () => void;
}) {
  const [link, setLink] = useState("");
  return db ? (
    <>
      <p>Link có hiệu lực 7 ngày. Tạo link mới sẽ thu hồi link trước.</p>
      <button
        type="button"
        onClick={() =>
          run(async () =>
            setLink(
              location.origin + "/invite/" + (await api("invite", { id })),
            ),
          )
        }
      >
        Tạo link mời
      </button>
      {link && (
        <>
          <QRCodeSVG value={link} size={164} />
          <input readOnly value={link} />
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(link)}
          >
            Sao chép link
          </button>
        </>
      )}
      <button
        type="button"
        className="light"
        onClick={() =>
          run(async () => {
            await api("revoke", { id });
            setLink("");
            close();
          })
        }
      >
        Thu hồi link
      </button>
    </>
  ) : (
    <p>Chế độ dùng thử lưu trên máy. Kết nối Supabase để mời bạn qua link.</p>
  );
}
