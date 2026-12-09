import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false } as never,
  reactStrictMode: false, // drei <Html> logs an unmount race under StrictMode double-mounting
};

export default nextConfig;
