import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { validWorkspacePath } from "../../lib/travel-path";

export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const { path = [] } = await params;
  if (!path.length) redirect("/trips");
  if (path[0] === "trips" && path.length === 2)
    redirect("/trips/" + encodeURIComponent(path[1]) + "/itinerary");
  if (!validWorkspacePath(path)) notFound();
  // The route-group layout owns the client state across these routes.
  return null;
}

export async function generateMetadata({ params }: {
  params: Promise<{ path?: string[] }>;
}): Promise<Metadata> {
  const { path = [] } = await params;
  if (path[0] === "admin") return { title: "Quản trị · ViVu", robots: { index: false, follow: false } };
  if (path[0] === "feedback") return { title: "Góp ý · ViVu" };
  return {};
}
