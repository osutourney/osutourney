import "@fontsource-variable/inter"
import "@fontsource-variable/jetbrains-mono"
import "@fontsource-variable/nunito"
import "@fontsource-variable/nunito-sans"
import "@osutourney/i18n/dashboard"
import "@osutourney/ui/styles.css"
import "./styles/referee.css"

import { enableFeedback } from "@osutourney/ui"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

/** Desktop feel: no browser context menu / reload shortcuts. */
function installNativeGuards() {
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase()
    const mod = event.ctrlKey || event.metaKey
    if (key === "f5" || (mod && key === "r")) {
      event.preventDefault()
    }
  }
  window.addEventListener("contextmenu", onContextMenu)
  window.addEventListener("keydown", onKeyDown)
}

installNativeGuards()
enableFeedback()

const rootEl = document.getElementById("root")
if (!rootEl) {
  throw new Error("Missing #root mount element")
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
