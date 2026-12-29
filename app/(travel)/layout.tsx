import { headers } from "next/headers";
import { redirect } from "next/navigation";
import TravelShell from "../TravelShell";
import { adminSection } from "../lib/admin/navigation";
import { adminPageState } from "../lib/admin/server";

// The proxy overwrites this route hint. It selects when the existing SSR
// admin gate runs, not the permission itself. Every privileged API still
// checks the authenticated user and database role.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const entry = (await headers()).get("x-vivu-entry-path") ?? "";
  const initialAdmin = adminSection(entry) ? await adminPageState() : undefined;
  if (initialAdmin?.kind === "login") redirect("/login?next=%2Fadmin");
  return <TravelShell initialAdmin={initialAdmin}>{children}</TravelShell>;
}
