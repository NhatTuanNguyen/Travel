export const ACTIVITY_PLACE_NAME_MAX = 120;

const clean = (value) => (typeof value === "string" ? value.trim() : "");

/** @param {{placeName?: unknown, place?: unknown}} activity */
export function activityLocation(activity) {
  const name = clean(activity.placeName);
  const place = clean(activity.place);
  return { name, place: place === name ? "" : place };
}

// Only known map hosts/routes receive the "Directions" label. Other user
// supplied links are preserved for display/export, not opened as maps.
function knownMapUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const host = url.hostname;
    const mapsPath = /^\/maps(?:\/|$)/.test(url.pathname);
    const google = [
      "www.google.com",
      "google.com",
      "www.google.com.vn",
      "google.com.vn",
    ];
    const googleMaps = ["maps.google.com", "maps.google.com.vn"];
    const osm = ["openstreetmap.org", "www.openstreetmap.org"];
    const applePath = /^\/(?:place|search|directions|guides)(?:\/|$)/.test(
      url.pathname,
    );
    const osmPath = /^\/(?:node|way|relation|search|directions)(?:\/|$)/.test(
      url.pathname,
    );
    if (
      (google.includes(host) && mapsPath) ||
      (googleMaps.includes(host) && (url.pathname === "/" || mapsPath)) ||
      (host === "maps.apple.com" && (url.pathname === "/" || applePath)) ||
      (osm.includes(host) && (url.pathname === "/" || osmPath)) ||
      (host === "maps.app.goo.gl" &&
        /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) ||
      (host === "goo.gl" && mapsPath)
    )
      return url.href;
  } catch {
    // Plain addresses are valid search terms, not URLs.
  }
  return null;
}
const looksLikeLink = (value) =>
  /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|(?:mailto|javascript|data|blob|tel|sms|file):)/i.test(
    value,
  );

/** @param {{placeName?: unknown, place?: unknown}} activity */
export function activityMapUrl(activity, tripPlace = "") {
  const { name, place } = activityLocation(activity);
  const map = knownMapUrl(place);
  if (map) return map;
  // Never treat an arbitrary web URL as a trusted directions link or send
  // it to Maps as a query. A venue name still makes a useful search.
  const terms = [name, place].filter((value) => value && !looksLikeLink(value));
  if (!terms.length) return null;
  const query = [...new Set([...terms, clean(tripPlace)].filter(Boolean))].join(
    ", ",
  );
  return (
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(query)
  );
}
