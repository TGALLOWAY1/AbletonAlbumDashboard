import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/macromap/sw.js",
        headers: [
          { key: "Service-Worker-Allowed", value: "/macromap" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
    ];
  },
  devIndicators: false,
};

export default nextConfig;
