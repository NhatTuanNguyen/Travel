// Keep local fixture production artifacts separate from deployable builds.
const nextConfig = {
  ...(process.env.VIVU_E2E_PRODUCTION === "1" ? { distDir: ".next-e2e" } : {}),
};
export default nextConfig;
