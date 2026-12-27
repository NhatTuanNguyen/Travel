import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Trip } from "../model";
import { api, configuration, db, persistTrip, readDemo } from "../lib/storage";

export type Run = (work: () => Promise<void>) => Promise<void>;
export type Save = (trip: Trip, create?: boolean) => Promise<void>;
export function useTravel(root: string, id: string) {
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [user, setUser] = useState("");
  const [who, setWho] = useState("Lan");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [preview, setPreview] = useState<{ name: string; host: string }>();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());

  const pending = useRef(false);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (configuration.mode === "invalid") throw Error(configuration.message);
      if (!db)
        return {
          user: "Lan",
          name: "Lan",
          trips: readDemo(),
          preview: undefined,
        };
      const { data, error } = await db.auth.getSession();
      if (error) throw Error(error.message);
      const account = data.session?.user;
      if (!account) return;
      const trips = await api("list");
      const preview =
        root === "invite" ? await api("preview", { token: id }) : undefined;
      return {
        user: account.id,
        name: account.email?.split("@")[0] || "Bạn",
        trips,
        preview,
      };
    }
    load()
      .then((data) => {
        if (cancelled) return;
        setLoadFailed(false);
        if (!data) {
          setUser("");
          setTrips([]);
          setPreview(undefined);
          return;
        }
        setUser(data.user);
        setWho(data.name);
        setTrips(data.trips);
        setPreview(data.preview);
      })
      .catch((e) => {
        if (!cancelled) {
          setLoadFailed(true);
          setError(e instanceof Error ? e.message : "Không thể tải chuyến đi.");
          setUser("");
          setTrips([]);
          setPreview(undefined);
        }
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [root, id]);
  async function run(work: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Thử lại sau");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function save(data: Trip, create = false) {
    setTrips(await persistTrip(trips, data, create));
    if (create) router.push("/trips/" + data.id + "/itinerary");
  }
  return {
    trips,
    user,
    who,
    ready,
    error,
    loadFailed,
    setError,
    preview,
    now,
    busy,
    run,
    save,
  };
}
