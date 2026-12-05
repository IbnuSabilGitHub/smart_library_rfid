import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  serverExternalPackages: ["node:sqlite"],
  allowedDevOrigins: [
    "192.168.*.*",
    "172.*.*.*",
    "10.*.*.*",
    "127.0.0.1",
  ],
}

export default nextConfig
