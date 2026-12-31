// Keep local fixture production artifacts separate from deployable builds.
const nextConfig = {
  ...(process.env.VIVU_E2E_PRODUCTION === "1" ? { distDir: ".next-e2e" } : {}),
  poweredByHeader: false,
  async redirects() {
    return [{ source: "/admin/youtube", destination: "/youtube", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Prevent clickjacking/base-tag/plugin injection without breaking
          // Next.js scripts, Supabase Auth, external weather or the map iframe.
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=()" },
        ],
      },
      {
        source: "/auth/callback",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};
export default nextConfig;
