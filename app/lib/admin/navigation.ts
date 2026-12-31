export const adminSections = [
  "overview",
  "users",
  "trips",
  "demo-trips",
  "feedback",
  "settings",
  "youtube",
] as const;
export type AdminSection = (typeof adminSections)[number];

export function adminPath(section: AdminSection) {
  return section === "overview" ? "/admin" : "/admin/" + section;
}

// Same small allowlist for server routes and in-shell client navigation.
// An arbitrary path, encoded slash, or unknown section is never rendered.
export function adminSection(pathname: string): AdminSection | undefined {
  return adminSections.find((section) => adminPath(section) === pathname);
}
