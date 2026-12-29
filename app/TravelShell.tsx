"use client";
import { usePathname } from "next/navigation";
import Travel from "./Travel";
import { travelPath, validWorkspacePath } from "./lib/travel-path";
import type { AdminPageState } from "./lib/admin/server";

// All protected areas use one layout. Native history updates the selected
// view without tearing down the account, trip list, or visited workspaces.
export default function TravelShell({
  children,
  initialAdmin,
}: {
  children: React.ReactNode;
  initialAdmin?: AdminPageState;
}) {
  const path = travelPath(usePathname());
  return validWorkspacePath(path) ? <Travel path={path} initialAdmin={initialAdmin} /> : children;
}
