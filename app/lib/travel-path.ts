// Keep server route validation and the persistent client shell in agreement.
const tabs = [
  "today",
  "itinerary",
  "expenses",
  "members",
  "album",
  "pose",
  "checklist",
  "summary",
];
export function validTravelPath(path: string[]) {
  const [root, id, tab] = path;
  if (root === "trips")
    return (
      path.length === 1 ||
      (path.length === 3 && Boolean(id) && tabs.includes(tab))
    );
  if (root === "demo-trip")
    return (
      path.length === 3 &&
      id === "dalat" &&
      tab !== "pose" &&
      tabs.includes(tab)
    );
  if (root === "invite") return path.length === 2 && Boolean(id);
  return path.length === 1 && (root === "profile" || root === "settings");
}
export function validWorkspacePath(path: string[]) {
  return validTravelPath(path) ||
    (path.length === 1 && path[0] === "feedback") ||
    (path[0] === "admin" && (path.length === 1 ||
      (path.length === 2 && ["users", "trips", "demo-trips", "feedback", "settings", "youtube"].includes(path[1]))));
}
export function travelPath(pathname: string) {
  try {
    return pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return [];
  }
}

// Intercept only canonical destinations owned by the authenticated workspace. Keep fresh
// documents and external/auth routes on Next's normal server navigation.
export function navigateTravel(href: string, replace = false): boolean {
  const path = travelPath(href);
  if (
    !validWorkspacePath(path) ||
    path.some(
      (segment) => segment === "." || segment === ".." || /[\\/]/.test(segment),
    ) ||
    href !== "/" + path.map(encodeURIComponent).join("/")
  )
    return false;
  if (window.location.pathname !== href) {
    if (replace) window.history.replaceState(null, "", href);
    else window.history.pushState(null, "", href);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return true;
}
