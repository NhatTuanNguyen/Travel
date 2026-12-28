import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Trip } from "../model";
import { loginPath, profileName, profileAvatar } from "../lib/supabase/auth-flow";
import { api, configuration, db, persistTrip, readDemo } from "../lib/storage";
import { createRefreshCoordinator } from "../lib/api/refresh";

export type Run = (work: () => Promise<void>) => Promise<void>;
export type Save = (trip: Trip, create?: boolean) => Promise<void>;
type SyncStatus = "demo" | "connecting" | "live" | "polling" | "stale";
type AccountData = {
  user:string; name:string; avatar:string; email:string; trips:Trip[];
  preview?:{name:string;host:string};
};
const tripIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useTravel(root: string, id: string) {
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [user, setUser] = useState("");
  const [who, setWho] = useState("Lan");
  const [avatar, setAvatar] = useState("");
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [preview, setPreview] = useState<{ name: string; host: string }>();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());
  const [syncStatus,setSyncStatus]=useState<SyncStatus>(db?"connecting":"demo");
  const pending = useRef(false);
  const refresher=useRef<ReturnType<typeof createRefreshCoordinator<AccountData | undefined>>|null>(null);

  useEffect(() => {
    let cancelled=false, loaded=false, failedInitial=false;
    let loadedUser="";
    let connection:SyncStatus=db?"polling":"demo";
    let debounce:ReturnType<typeof setTimeout>|undefined;
    let channel:ReturnType<NonNullable<typeof db>["channel"]>|null=null;

    async function load():Promise<AccountData|undefined> {
      if (configuration.mode === "invalid") throw Error(configuration.message);
      if (!db) return {user:"Lan",name:"Lan",avatar:"",email:"",trips:readDemo()};
      const {data,error}=await db.auth.getUser();
      if(error && (error.status===0 || error.status>=500 || error.status===429))
        throw Error("Không thể kết nối dịch vụ đăng nhập.");
      const account=data.user;
      if(!account)return;
      const trips=root==="profile"||root==="settings"?[]:await api("list");
      const preview=root==="invite"?await api("preview",{token:id}):undefined;
      return {user:account.id,name:profileName(account.user_metadata,account.email),
        avatar:profileAvatar(account.user_metadata),email:account.email??"",trips,preview};
    }
    const stopChannel=()=>{
      if (channel&&db) void db.removeChannel(channel).catch(()=>{});
      channel=null;
      connection=db?"polling":"demo";
    };
    const controller=createRefreshCoordinator(load,(data)=>{
      if(failedInitial){setError("");failedInitial=false;}
      loaded=true;
      setReady(true);
      setLoadFailed(false);
      setSyncStatus(connection);
      if(!data){
        loadedUser="";setUser("");setAvatar("");setEmail("");setTrips([]);setPreview(undefined);
        stopChannel();setSyncStatus(connection);
        return;
      }
      loadedUser=data.user;setUser(data.user);setWho(data.name);setAvatar(data.avatar);setEmail(data.email);
      setTrips(data.trips);setPreview(data.preview);
      // If membership was revoked or the trip deleted, immediately stop
      // observing it; the authoritative list no longer contains that trip.
      if(root==="trips"&&id&&!data.trips.some(t=>t.id===id)){stopChannel();setSyncStatus(connection);}
    },(e)=>{
      setReady(true);
      setSyncStatus("stale");
      if(loaded)return; // Keep previously verified data on transient network failure.
      failedInitial=true;
      setLoadFailed(true);
      setError(e instanceof Error?e.message:"Không thể tải chuyến đi.");
      setUser("");setAvatar("");setEmail("");setTrips([]);setPreview(undefined);
    });
    refresher.current=controller;
    if(pending.current)controller.beginMutation();
    const requestRefresh=()=>{
      if(cancelled||document.visibilityState==="hidden")return;
      if(debounce)clearTimeout(debounce);
      debounce=setTimeout(()=>void controller.refresh(),180);
    };
    if(db && root==="trips" && tripIdPattern.test(id??"")){
      channel=db.channel("trip-sync:"+id+":"+crypto.randomUUID())
        .on("postgres_changes",{event:"UPDATE",schema:"vivu",table:"trip_sync",filter:"trip_id=eq."+id},requestRefresh)
        .subscribe(status=>{
          if(cancelled||!channel)return;
          connection=status==="SUBSCRIBED"?"live":"polling";
          setSyncStatus(connection);
          if(status==="SUBSCRIBED")requestRefresh();
        });
    }
    void controller.refresh();
    const timer=setInterval(()=>setNow(new Date()),30000);
    const polling=db?setInterval(requestRefresh,30000):undefined;
    if(db){
      window.addEventListener("focus",requestRefresh);
      window.addEventListener("online",requestRefresh);
      document.addEventListener("visibilitychange",requestRefresh);
    }
    const subscription=db?.auth.onAuthStateChange((event,session)=>{
      // Never call Supabase methods inside its auth callback.
      if(event==="SIGNED_OUT"&&!cancelled){
        controller.dispose();
        setUser("");setTrips([]);setPreview(undefined);
        location.replace(loginPath(location.pathname));
      }
      if((event==="SIGNED_IN"&&session?.user.id!==loadedUser)||event==="TOKEN_REFRESHED")requestRefresh();
    }).data.subscription;
    return ()=>{
      cancelled=true;controller.dispose();
      if(refresher.current===controller)refresher.current=null;
      clearInterval(timer);if(polling)clearInterval(polling);
      if(debounce)clearTimeout(debounce);
      window.removeEventListener("focus",requestRefresh);
      window.removeEventListener("online",requestRefresh);
      document.removeEventListener("visibilitychange",requestRefresh);
      subscription?.unsubscribe();
      stopChannel();
    };
  },[root,id]);

  async function run(work:()=>Promise<void>){
    if(pending.current)return;
    pending.current=true;
    refresher.current?.beginMutation();
    setBusy(true);setError("");
    try{await work();}
    catch(e){setError(e instanceof Error?e.message:"Thử lại sau");}
    finally{
      pending.current=false;
      setBusy(false);
      refresher.current?.endMutation();
    }
  }
  async function save(data:Trip,create=false){
    setTrips(await persistTrip(trips,data,create));
    if(create)router.push("/trips/"+data.id+"/itinerary");
  }
  return {trips,user,who,avatar,email,ready,error,loadFailed,setError,preview,now,busy,run,save,syncStatus};
}
