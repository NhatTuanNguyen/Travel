// Explicit, read-only check for the developer's own staging account.
// The user runs this on their computer; do not send OTP/access tokens to chat.
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";
import { readSupabaseConfig } from "../app/lib/supabase/config.ts";
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), true);
const config = readSupabaseConfig();
if (!process.argv.includes("--staging") || config.mode !== "live") {
  console.error("Configure .env.local for a staging project, then run npm run check:supabase -- --staging");
  process.exit(1);
}
const rl = createInterface({input:process.stdin,output:process.stdout});
const db=createClient(config.url,config.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
try {
  const answer=await rl.question(`Confirm this is a STAGING project (${config.url}). Type staging to continue: `);
  if(answer!=="staging") throw Error("Cancelled; no request sent.");
  const email=(await rl.question("Existing staging test account email: ")).trim();
  const sent=await db.auth.signInWithOtp({email,options:{shouldCreateUser:false}});
  if(sent.error)throw Error(sent.error.message);
  const token=(await rl.question("Enter the OTP from your email locally: ")).trim();
  const login=await db.auth.verifyOtp({email,token,type:"email"});
  if(login.error)throw Error(login.error.message);
  const legacy=await db.rpc("travel",{op:"list",payload:{}});
  if(legacy.error)throw Error("Legacy RPC: "+legacy.error.message);
  const relational=await db.schema("vivu").from("trips").select("id,version");
  if(relational.error)throw Error("Relational schema: "+relational.error.message);
  const key=(t)=>t.id+":"+t.version;
  const a=legacy.data.map(key).sort();
  const b=relational.data.map(key).sort();
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error("RPC and relational visible IDs/versions differ. Reconcile before continuing.");
  console.log(`PASS: authenticated RPC and RLS projection agree on ${a.length} visible trips.`);
  if(!a.length)console.log("No visible trips; create a test trip in the staging app and repeat.");
} catch(e) {
  console.error(e instanceof Error?e.message:"Staging check failed.");
  process.exitCode=1;
} finally {
  // The session is ephemeral and never saved to disk.
  rl.close();
}
