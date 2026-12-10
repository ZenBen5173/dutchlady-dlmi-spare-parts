import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the dev-only "N" badge would sit on top of the Quick log bot (bottom right) or the sidebar (bottom left)
  devIndicators: false,
  experimental: {
    // only bundle the pieces of these packages a page actually imports
    optimizePackageImports: ["radix-ui", "motion", "@dnd-kit/core", "@dnd-kit/sortable"],
  },
};

export default nextConfig;
