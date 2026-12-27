import globals from "globals"
import { reactInternalConfig } from "./react-internal.js"

/** @type {import("eslint").Linter.Config[]} */
export const nextConfig = [
  ...reactInternalConfig,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
]

export default nextConfig
