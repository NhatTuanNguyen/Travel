import { Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { api, db } from "../lib/storage";
import type { Run } from "../hooks/useTravel";
export function Invitation({
  preview,
  run,
  id,
  who,
}: {
  preview?: { host: string; name: string };
  run: Run;
  id: string;
  who: string;
}) {
  const router = useRouter();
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
          <button
            onClick={() =>
              run(async () => {
                router.push(
                  "/trips/" +
                    (await api("join", { token: id, name: who })) +
                    "/itinerary",
                );
              })
            }
          >
            Tham gia
          </button>
        </>
      )}
      {!db && "Cần kết nối Supabase để tham gia."}
    </section>
  );
}
