import { notFound, redirect } from "next/navigation";
import Travel from "../Travel";

export default async function Page({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const [root, id, tab] = path;
  if (!root) redirect("/trips");
  if (root === "trips") {
    if (id && !tab) redirect("/trips/" + encodeURIComponent(id) + "/itinerary");
    if (path.length > 3 || (tab && !["today", "itinerary", "expenses", "members", "album", "pose", "checklist", "summary"].includes(tab))) notFound();
  } else if (root === "invite") {
    if (!id || path.length !== 2) notFound();
  } else if (!["profile", "settings"].includes(root) || path.length !== 1) notFound();
  return <Travel key={path.slice(0,2).join("/")} path={path} />;
}
