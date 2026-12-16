import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: "/plan-board", destination: "/plan-board/index.html" },
      { source: "/plan-board/", destination: "/plan-board/index.html" },
    ];
  },
};

export default nextConfig;
