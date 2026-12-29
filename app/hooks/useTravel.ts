import { useState, useEffect, useRef, useCallback } from "react";
import { navigateTravel } from "../lib/travel-path";
import type { Trip } from "../model";
import { clearAdminRole, preloadAdminRole } from "../lib/admin/role-hint";
import {
  loginPath,
  profileName,
  profileAvatar,
} from "../lib/supabase/auth-flow";
import {
  api,
  configuration,
  db,
  persistTrip,
  readDemo,
  getTripSnapshot,
  ApiRequestError,
  DEMO_STORAGE_KEY,
  type InvitePreview,
} from "../lib/storage";
import { createRefreshCoordinator } from "../lib/api/refresh";
import { withRequestDeadline, RequestDeadlineError } from "../lib/api/deadline";
import { mergeTripSnapshot, travelReadMode, reuseWorkspaceRoute } from "../lib/api/snapshot";

export type Run = (work: () => Promise<void>) => Promise<void>;
export type Save = (trip: Trip, create?: boolean) => Promise<void>;
type SyncStatus = "demo" | "connecting" | "live" | "polling" | "stale";
type AccountData = {
  user: string;
  name: string;
  avatar: string;
  email: string;
  trips: Trip[];
  preview?: InvitePreview;
  fullStamp?: number;
};
const tripIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useTravel(root: string, id: string) {
  const [trips, setTrips] = useState<Trip[]>([]),
    tripCache = useRef<Trip[]>([]);
  const accountId = useRef("");
  const lastFullList = useRef(0);
  const verifiedAt = useRef(0);
  const leaving = useRef(false);
  const logoutPending = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const [listReady, setListReady] = useState(false);
  const [settledPath, setSettledPath] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const routeKey = root + ":" + (id ?? "");
  const [user, setUser] = useState(""),
    [who, setWho] = useState("Lan"),
    [avatar, setAvatar] = useState(""),
    [email, setEmail] = useState("");
  const [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [loadFailed, setLoadFailed] = useState(false);
  const [preview, setPreview] = useState<InvitePreview>();
  const [busy, setBusy] = useState(false),
    [now, setNow] = useState(new Date());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    db ? "connecting" : "demo",
  );
  const pending = useRef(false);
  const refresher = useRef<ReturnType<
    typeof createRefreshCoordinator<AccountData | undefined>
  > | null>(null);

  const redirectToLogin = useCallback((url: string) => {
    if (leaving.current) return;
    leaving.current = true;
    setSigningOut(true);
    location.replace(url);
  }, []);

  useEffect(() => {
    let cancelled = false,
      loaded = Boolean(accountId.current),
      failedInitial = false,
      loadedUser = accountId.current;
    let connection: SyncStatus = db ? "polling" : "demo";
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<NonNullable<typeof db>["channel"]> | null = null;
    let fullRequested = 0,
      fullCompleted = 0,
      lastFullAt = lastFullList.current;
    const currentTrip = root === "trips" && tripIdPattern.test(id ?? "");
    async function load(): Promise<AccountData | undefined> {
      if (configuration.mode === "invalid") throw Error(configuration.message);
      if (!db)
        return {
          user: "Lan",
          name: "Lan",
          avatar: "",
          email: "",
          trips: readDemo(),
        };
      // User verification happens before every read; the REST endpoint also
      // verifies its bearer, including conditional GETs.
      const { data, error } = await withRequestDeadline(() =>
        db.auth.getUser(),
      ).catch((error) => {
        if (error instanceof RequestDeadlineError)
          throw Error("Dịch vụ đăng nhập phản hồi quá lâu. Vui lòng thử lại.");
        throw error;
      });
      if (
        error &&
        (error.status === undefined ||
          error.status === 0 ||
          error.status >= 500 ||
          error.status === 429)
      )
        throw Error("Không thể kết nối dịch vụ đăng nhập.");
      const account = data.user;
      if (cancelled || leaving.current || !account) return;
      if (loadedUser && loadedUser !== account.id) {
        // Never retain an earlier account's cache after identity changes.
        clearAccount();
        loaded = false;
        setReady(false);
      }
      // Start the role hint alongside trip loading, not when the account
      // menu is opened or when a trip tab is switched.
      void preloadAdminRole(account.id);
      const mode = travelReadMode(
        {
          root,
          id,
          user: account.id,
          loadedUser,
          loaded,
          requested: fullRequested,
          completed: fullCompleted,
          lastFullAt,
          now: Date.now(),
        },
        currentTrip,
      );
      const fullStamp = mode === "list" ? fullRequested : undefined;
      const base = tripCache.current;
      // Both reads use the same verified identity. Neither depends on the
      // other, so invitation previews need not wait for the full trip list.
      const [incoming, preview] = await Promise.all([
        mode === "list"
          ? api("list", {}, account.id)
          : mode === "snapshot"
            ? getTripSnapshot(
                id,
                base.find((trip) => trip.id === id),
                account.id,
              ).then((snapshot) => mergeTripSnapshot(base, id, snapshot))
            : base,
        root === "invite" && tripIdPattern.test(id ?? "")
          ? api("preview", { token: id }, account.id).catch((error) => {
              // An expired/revoked link is not a failure of the trip list.
              if (error instanceof ApiRequestError && error.status === 404)
                return undefined;
              throw error;
            })
          : undefined,
      ]);
      return {
        user: account.id,
        name: profileName(account.user_metadata, account.email),
        avatar: profileAvatar(account.user_metadata),
        email: account.email ?? "",
        trips: incoming,
        preview,
        fullStamp,
      };
    }
    const stopChannel = () => {
      const old = channel;
      channel = null;
      if (old && db) void db.removeChannel(old).catch(() => {});
      connection = db ? "polling" : "demo";
    };
    const clearAccount = () => {
      loadedUser = "";
      accountId.current = "";
      clearAdminRole();
      lastFullList.current = 0;
      verifiedAt.current = 0;
      lastFullAt = 0;
      tripCache.current = [];
      setListReady(false);
      setSettledPath("");
      setRefreshError("");
      loaded = false;
      setUser("");
      setAvatar("");
      setEmail("");
      setTrips([]);
      setPreview(undefined);
      stopChannel();
    };
    const controller = createRefreshCoordinator(
      load,
      (data) => {
        if (failedInitial) {
          setError("");
          failedInitial = false;
        }
        loaded = true;
        setRefreshError("");
        setReady(true);
        setLoadFailed(false);
        if (!data) {
          clearAccount();
          setSyncStatus(connection);
          return;
        }
        if (data.fullStamp !== undefined) {
          fullCompleted = Math.max(fullCompleted, data.fullStamp);
          lastFullAt = Date.now();
          lastFullList.current = lastFullAt;
        }
        loadedUser = data.user;
        accountId.current = data.user;
        verifiedAt.current = Date.now();
        setSettledPath(routeKey);
        if (data.fullStamp !== undefined || !db) setListReady(true);
        setUser(data.user);
        setWho(data.name);
        setAvatar(data.avatar);
        setEmail(data.email);
        tripCache.current = data.trips;
        setTrips(data.trips);
        setPreview(data.preview);
        // Subscribe only while we are still an active member of this trip.
        if (currentTrip && data.trips.some((t) => t.id === id)) startChannel();
        else if (channel) stopChannel();
        setSyncStatus(connection);
      },
      (e) => {
        setReady(true);
        setSyncStatus("stale");
        if (e instanceof ApiRequestError && e.status === 401) {
          failedInitial = true;
          clearAccount();
          setLoadFailed(false);
          setError(e.message);
          return;
        }
        if (loaded) {
          // Keep the verified view usable on a temporary network error,
          // but do not misreport an uncached destination as missing.
          setRefreshError(
            e instanceof Error ? e.message : "Không thể tải chuyến đi.",
          );
          return;
        }
        failedInitial = true;
        setLoadFailed(true);
        setError(e instanceof Error ? e.message : "Không thể tải chuyến đi.");
        clearAccount();
      },
    );
    refresher.current = controller;
    if (pending.current) controller.beginMutation();
    const requestRefresh = (forceFull = false) => {
      if (cancelled || document.visibilityState === "hidden") return;
      if (forceFull) fullRequested++;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void controller.refresh(), 180);
    };
    const refreshOnFocus = () => requestRefresh(true);
    function startChannel() {
      if (!db || channel || !currentTrip || cancelled) return;
      const next = db.channel("trip-sync:" + id + ":" + crypto.randomUUID()).on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "vivu",
          table: "trip_sync",
          filter: "trip_id=eq." + id,
        },
        () => requestRefresh(),
      );
      channel = next;
      next.subscribe((status) => {
        if (cancelled || channel !== next) return;
        connection = status === "SUBSCRIBED" ? "live" : "polling";
        setSyncStatus(connection);
        if (status === "SUBSCRIBED") requestRefresh();
      });
    }
    // Soft navigation between cached account sections does not need another
    // Auth round trip or list read. Polling, focus, mutations and realtime
    // still revalidate data, and direct entry must verify the account.
    if (db && loadedUser && reuseWorkspaceRoute({
      root, id, now: Date.now(), verifiedAt: verifiedAt.current,
      lastFullAt: lastFullList.current,
    })) {
      setSettledPath(routeKey);
      setReady(true);
    } else void controller.refresh();
    const clock = setInterval(() => setNow(new Date()), 30000);
    const polling =
      db && root === "trips"
        ? setInterval(() => requestRefresh(), 30000)
        : undefined;
    // Demo mode also needs fresh snapshots when another tab writes.
    const refreshOnStorage = (event: StorageEvent) => {
      if (event.key === DEMO_STORAGE_KEY || event.key === null) requestRefresh();
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    if (db) {
      window.addEventListener("online", refreshOnFocus);
    } else window.addEventListener("storage", refreshOnStorage);
    const subscription = db?.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      // Never call Supabase methods in the callback. Clear cached business data
      // before any cross-tab sign-in/account change can reuse the old view.
      if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && loadedUser && !session)) {
        controller.dispose();
        // Hide all private content before clearing account state; never
        // render the transient sign-in-link fallback from the old route.
        setSigningOut(true);
        clearAccount();
        redirectToLogin(logoutPending.current ? "/login" : loginPath(location.pathname));
        return;
      }
      if (
        (event === "SIGNED_IN" || event === "INITIAL_SESSION") &&
        loadedUser &&
        session?.user.id !== loadedUser
      ) {
        controller.dispose();
        setReady(false);
        clearAccount();
        location.reload();
        return;
      }
      if (event === "TOKEN_REFRESHED" || (event === "SIGNED_IN" && !loadedUser))
        requestRefresh(true);
    }).data.subscription;
    return () => {
      cancelled = true;
      controller.dispose();
      if (refresher.current === controller) refresher.current = null;
      clearInterval(clock);
      if (polling) clearInterval(polling);
      if (debounce) clearTimeout(debounce);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener("online", refreshOnFocus);
      window.removeEventListener("storage", refreshOnStorage);
      document.removeEventListener("visibilitychange", refreshOnFocus);
      subscription?.unsubscribe();
      stopChannel();
    };
  }, [root, id, routeKey, redirectToLogin]);
  async function logout() {
    if (!db || logoutPending.current || leaving.current || pending.current) return;
    logoutPending.current = true;
    setSigningOut(true);
    setError("");
    try {
      const { error } = await db.auth.signOut({ scope: "local" });
      if (error) throw error;
      redirectToLogin("/login");
    } catch {
      if (!leaving.current) {
        logoutPending.current = false;
        setSigningOut(false);
        setError("Không thể đăng xuất. Vui lòng thử lại.");
      }
    }
  }
  async function run(work: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    refresher.current?.beginMutation();
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Thử lại sau");
    } finally {
      pending.current = false;
      setBusy(false);
      refresher.current?.endMutation();
    }
  }
  function forgetTrip(id: string) {
    const updated = tripCache.current.filter((trip) => trip.id !== id);
    tripCache.current = updated;
    setTrips(updated);
  }
  async function save(data: Trip, create = false) {
    const ownerAtStart = accountId.current;
    if (!ownerAtStart || user !== ownerAtStart) throw Error("Tài khoản đã thay đổi. Vui lòng đăng nhập lại.");
    const updated = await persistTrip(tripCache.current, data, create, ownerAtStart);
    if (ownerAtStart !== accountId.current) return;
    tripCache.current = updated;
    setTrips(updated);
    if (create) navigateTravel("/trips/" + data.id + "/itinerary");
  }
  return {
    trips,
    signingOut,
    logout,
    user,
    who,
    avatar,
    email,
    ready,
    routeReady: settledPath === routeKey,
    listReady,
    refreshError,
    retry: () => void refresher.current?.refresh(),
    forgetTrip,
    error,
    loadFailed,
    setError,
    preview,
    now,
    busy,
    run,
    save,
    syncStatus,
  };
}
