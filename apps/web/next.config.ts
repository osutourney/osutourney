import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Required for the production Docker image (apps/web/Dockerfile).
  output: "standalone",
  // bbxlang embeds its WebAssembly as JS: load it from node_modules instead of bundling it.
  serverExternalPackages: ["bbxlang"],
  transpilePackages: [
    "@osutourney/ui",
    "@osutourney/tokens",
    "@osutourney/api-client",
    "@osutourney/config",
    "@osutourney/i18n",
    "@osutourney/contracts",
  ],
}

export default nextConfig
