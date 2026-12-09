import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // keep the dev-only "N" badge away from the sidebar's sign-out row
  devIndicators: { position: "bottom-right" },
  experimental: {
    // only bundle the pieces of these packages a page actually imports
    optimizePackageImports: ["radix-ui", "motion", "@dnd-kit/core", "@dnd-kit/sortable"],
  },
};

export default nextConfig;
