import { useEffect, useState } from "react";
import { Smartphone, CheckCircle2 } from "lucide-react";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
export function InstallHint() {
  const [request, setRequest] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const update = () =>
      setInstalled(
        standalone.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
      );
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setRequest(event as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setRequest(null);
    };
    const frame = requestAnimationFrame(update);
    standalone.addEventListener?.("change", update);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      cancelAnimationFrame(frame);
      standalone.removeEventListener?.("change", update);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (installed)
    return (
      <section className="install-hint">
        <h3>
          <CheckCircle2 /> ViVu đang mở dưới dạng ứng dụng
        </h3>
      </section>
    );
  return (
    <section className="install-hint">
      <h3>
        <Smartphone /> Thêm ViVu vào màn hình chính
      </h3>
      <p>
        Mở nhanh như một app khi đi du lịch. Vẫn cần kết nối mạng cho dữ liệu
        nhóm và camera cần HTTPS.
      </p>
      {request && (
        <button
          onClick={() =>
            void request
              .prompt()
              .then(() => request.userChoice)
              .then((choice) => {
                if (choice.outcome === "accepted") setInstalled(true);
                setRequest(null);
              })
              .catch(() => setRequest(null))
          }
        >
          Cài ViVu
        </button>
      )}
      <details>
        <summary>Hướng dẫn trên điện thoại</summary>
        <p>
          <b>iPhone:</b> mở bằng Safari → Chia sẻ → Thêm vào MH chính → chọn Mở
          dưới dạng ứng dụng nếu có.
        </p>
        <p>
          <b>Android:</b> mở bằng Chrome → menu ⋮ → Cài ứng dụng hoặc Thêm vào
          màn hình chính.
        </p>
        <small>
          Nút cài đặt phụ thuộc trình duyệt và thiết bị. Không cần tải từ App
          Store.
        </small>
      </details>
    </section>
  );
}
