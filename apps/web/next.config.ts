import path from "node:path"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Required for the production Docker image (deploy/web.Dockerfile). The root is explicit
  // because Next.js guesses it from the lockfiles it finds, even outside the repo.
  output: "standalone",
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  // bbxlang embeds its WebAssembly as JS: load it from node_modules instead of bundling it.
  serverExternalPackages: ["bbxlang", "@bbxlang/html"],
  // Pages kept by the browser: going back, or clicking a link just hovered, is instant.
  // `static` also covers those prefetched pages, so it stays short (live scores).
  experimental: { staleTimes: { dynamic: 30, static: 30 } },
  transpilePackages: [
    "@osutourney/ui",
    "@osutourney/tokens",
    "@osutourney/api-client",
    "@osutourney/config",
    "@osutourney/i18n",
    "@osutourney/contracts",
    "@osutourney/rules",
    "@osutourney/slots",
  ],
}

export default nextConfig
