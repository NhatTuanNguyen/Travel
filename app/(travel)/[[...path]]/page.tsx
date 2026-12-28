import { notFound, redirect } from "next/navigation";
import { validTravelPath } from "../../lib/travel-path";

export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const { path = [] } = await params;
  if (!path.length) redirect("/trips");
  if (path[0] === "trips" && path.length === 2)
    redirect("/trips/" + encodeURIComponent(path[1]) + "/itinerary");
  if (!validTravelPath(path)) notFound();
  // The route-group layout owns the client state across these routes.
  return null;
}
