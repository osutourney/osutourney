import nextConfig from "@osutourney/eslint-config/next"

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...nextConfig,
  // Offline PNG render helpers are Node scripts, not app runtime.
  { ignores: ["next-env.d.ts", "scripts/**"] },
]
