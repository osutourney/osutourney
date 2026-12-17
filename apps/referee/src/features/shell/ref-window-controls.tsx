import { getCurrentWindow } from "@tauri-apps/api/window"
import { IconBoxMultiple, IconMinus, IconSquare, IconX } from "@tabler/icons-react"
import { useEffect, useState } from "react"
import { isTauriRuntime } from "../../lib/irc-bridge"

/** Custom minimize / maximize / close for undecorated Tauri windows. */
export function RefWindowControls() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!isTauriRuntime()) return
    const win = getCurrentWindow()
    let cancelled = false
    void win.isMaximized().then((value) => {
      if (!cancelled) setMaximized(value)
    })
    const unlisten = win.onResized(() => {
      void win.isMaximized().then((value) => {
        if (!cancelled) setMaximized(value)
      })
    })
    return () => {
      cancelled = true
      void unlisten.then((fn) => fn())
    }
  }, [])

  if (!isTauriRuntime()) return null

  return (
    <div className="ref-window-controls" role="group" aria-label="Window">
      <button
        type="button"
        className="ref-window-controls__btn"
        aria-label="Minimize"
        onClick={() => void getCurrentWindow().minimize()}
      >
        <IconMinus size={14} stroke={1.75} />
      </button>
      <button
        type="button"
        className="ref-window-controls__btn"
        aria-label={maximized ? "Restore" : "Maximize"}
        onClick={() => void getCurrentWindow().toggleMaximize()}
      >
        {maximized ? (
          <IconBoxMultiple size={13} stroke={1.75} />
        ) : (
          <IconSquare size={12} stroke={1.75} />
        )}
      </button>
      <button
        type="button"
        className="ref-window-controls__btn ref-window-controls__btn--close"
        aria-label="Close"
        onClick={() => void getCurrentWindow().close()}
      >
        <IconX size={14} stroke={1.75} />
      </button>
    </div>
  )
}
