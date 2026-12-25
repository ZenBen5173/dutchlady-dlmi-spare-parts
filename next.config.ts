import type { NextConfig } from "next";

// Set only by scripts/preview.mjs (npm run preview), never on the live site.
const warm = process.env.NODE_ENV === "development" && process.env.DLMI_PREVIEW === "1";

const nextConfig: NextConfig = {
  // the dev-only "N" badge would sit on top of the Quick log bot (bottom right) or the sidebar (bottom left)
  devIndicators: false,
  // pictures rarely change: kept for a day, and shown from the device while a newer one is fetched
  headers: async () => [
    {
      source: "/:kind(training|avatars|sample-parts)/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000" }],
    },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
  ],
  experimental: {
    // a page that was opened or prepared before opens at once: the pages read their data in the browser anyway
    staleTimes: { dynamic: 600, static: 1800 },
    // only bundle the pieces of these packages a page actually imports
    optimizePackageImports: ["radix-ui", "motion", "@dnd-kit/core", "@dnd-kit/sortable"],
  },
  ...(warm && {
    // keep every prepared page ready instead of dropping it after a minute
    onDemandEntries: { maxInactiveAge: 24 * 60 * 60 * 1000, pagesBufferLength: 100 },
    // lets the script prepare pages without signing in; the app layout still sends anyone without a login away
    rewrites: async () => [{ source: "/try/warm/:path*", destination: "/:path*" }],
  }),
};

export default nextConfig;
