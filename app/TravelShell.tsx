"use client";
import { usePathname } from "next/navigation";
import Travel from "./Travel";
import { travelPath, validTravelPath } from "./lib/travel-path";

// A catch-all page is replaced on navigation even with the same React key.
// The route-group layout survives, retaining verified in-memory trip data.
export default function TravelShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const path = travelPath(pathname);
  return validTravelPath(path) ? <Travel path={path} /> : children;
}
