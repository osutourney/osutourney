import { getCurrentWindow } from "@tauri-apps/api/window"
import { isTauriRuntime } from "../../lib/irc-bridge"
import { RefWindowControls } from "./ref-window-controls"

/**
 * Native-style window chrome: brand + title on the left, drag strip, controls
 * flush top-right. Only rendered inside Tauri (browser/Vite keeps the OS bar).
 */
export function RefTitlebar() {
  if (!isTauriRuntime()) return null

  async function onTitlebarDoubleClick() {
    try {
      await getCurrentWindow().toggleMaximize()
    } catch {
      /* ignore */
    }
  }

  return (
    <header className="ref-titlebar">
      <div
        className="ref-titlebar__drag"
        data-tauri-drag-region
        onDoubleClick={() => void onTitlebarDoubleClick()}
      >
        <img
          className="ref-titlebar__mark"
          src="/brand/logo-mark.svg"
          alt=""
          width={16}
          height={16}
          draggable={false}
        />
        <span className="ref-titlebar__title">OsuTourney Referee</span>
      </div>
      <RefWindowControls />
    </header>
  )
}
