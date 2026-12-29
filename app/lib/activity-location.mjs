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

// A coordinate pair is a useful map query only if both values are valid.
// In particular, do not mistake a Google Maps camera ("@lat,lon") for a pin.
const pairPattern = /^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/;
function coordinates(value) {
  const match = clean(value).match(pairPattern);
  if (!match) return null;
  const lat = Number(match[1]),
    lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? `${lat},${lon}` : null;
}
const searchTerm = (value) => {
  const term = clean(value);
  if (!term || looksLikeLink(term)) return "";
  return pairPattern.test(term) ? coordinates(term) || "" : term;
};

// Extract only explicit places/searches from allowlisted map links. Short URLs
// and OSM object IDs cannot be resolved locally without a network request.
function mapLinkQuery(map) {
  const url = new URL(map);
  const q = url.searchParams;
  if (url.hostname === "maps.apple.com") {
    return coordinates(q.get("ll")) || searchTerm(q.get("q")) || null;
  }
  if (
    url.hostname === "openstreetmap.org" ||
    url.hostname === "www.openstreetmap.org"
  ) {
    if (q.has("mlat") && q.has("mlon"))
      return coordinates(`${q.get("mlat")},${q.get("mlon")}`);
    return searchTerm(q.get("query")) || null;
  }
  const google = [
    "www.google.com",
    "google.com",
    "www.google.com.vn",
    "google.com.vn",
    "maps.google.com",
    "maps.google.com.vn",
  ];
  if (!google.includes(url.hostname)) return null;
  const query = q.get("query") ?? q.get("q") ?? q.get("destination");
  if (query) return searchTerm(query) || null;
  const match = url.pathname.match(/^\/maps\/place\/([^/]+)/);
  try {
    return match
      ? searchTerm(decodeURIComponent(match[1]).replace(/\+/g, " ")) || null
      : null;
  } catch {
    return null;
  }
}

const searchUrl = (query) =>
  "https://www.google.com/maps/search/?api=1&query=" +
  encodeURIComponent(query);

/** @param {{placeName?: unknown, place?: unknown}} activity */
export function activityMapTarget(activity, tripPlace = "") {
  const { name, place } = activityLocation(activity);
  const map = knownMapUrl(place);
  // A raw coordinate pair is already precise; adding venue/city text would
  // break coordinate lookup. Non-map links never become map search terms.
  const point = coordinates(place);
  const terms = [name, place].map(searchTerm).filter(Boolean);
  const query =
    point ||
    (terms.length
      ? [...new Set([...terms, searchTerm(tripPlace)].filter(Boolean))].join(
          ", ",
        )
      : "");
  if (map) {
    const explicitQuery = mapLinkQuery(map);
    return {
      href: map,
      query: explicitQuery || query || null,
      approximate: !explicitQuery && !!query,
    };
  }
  return query ? { href: searchUrl(query), query, approximate: false } : null;
}

/** @param {{placeName?: unknown, place?: unknown}} activity */
export function activityMapUrl(activity, tripPlace = "") {
  return activityMapTarget(activity, tripPlace)?.href ?? null;
}

/**
 * For precise coordinates (or a known city-wide area) use the standard
 * OpenStreetMap embed, avoiding Google's keyless text-search redirect.
 * Never infer a venue coordinate from a trip-city center.
 * @param {string} query
 * @param {{lat: number, lon: number} | undefined} [area]
 */
export function mapEmbedUrl(query, area) {
  const point = coordinates(query);
  const center = point
    ? point.split(",").map(Number)
    : area && [area.lat, area.lon];
  if (center && center.every(Number.isFinite)) {
    const [lat, lon] = center;
    // OSM's Web Mercator tiles do not cover the poles.
    if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180) {
      const radius = point ? 0.009 : 0.045;
      const left = Math.max(-180, lon - radius);
      const right = Math.min(180, lon + radius);
      const bottom = Math.max(-85.05, lat - radius);
      const top = Math.min(85.05, lat + radius);
      const params = new URLSearchParams({
        bbox: [left, bottom, right, top].map((n) => n.toFixed(6)).join(","),
        layer: "mapnik",
      });
      if (point) params.set("marker", point);
      return "https://www.openstreetmap.org/export/embed.html?" + params;
    }
  }
  return (
    "https://www.google.com/maps?output=embed&q=" + encodeURIComponent(query)
  );
}
