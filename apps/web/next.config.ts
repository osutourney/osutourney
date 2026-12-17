import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Required for the production Docker image (apps/web/Dockerfile).
  output: "standalone",
  transpilePackages: [
    "@osutourney/ui",
    "@osutourney/tokens",
    "@osutourney/api-client",
    "@osutourney/config",
    "@osutourney/i18n",
    "@osutourney/portal",
    "@osutourney/contracts",
  ],
}

export default nextConfig
