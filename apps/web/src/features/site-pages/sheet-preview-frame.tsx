"use client"

import { SHEET_PREVIEW_READY, type SheetPreviewMessage } from '@osutourney/contracts/site-pages';
import { useEffect, useRef, useState } from "react"
import { useElementSize } from "./use-element-size"

/**
 * The preview page in a frame as wide as the device, scaled down to fit the pane. A narrower
 * window of its own is what makes the media queries of the site apply.
 */
export function SheetPreviewFrame({
  lng,
  width,
  message,
  title,
}: {
  lng: string
  width: number
  message: SheetPreviewMessage | null
  title: string
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const size = useElementSize(pane)
  /** Times the frame said it is listening: a reload asks for the sheet again. */
  const [ready, setReady] = useState(0)
  const scale = size.width ? Math.min(1, size.width / width) : 1

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return
      if (event.data?.type === SHEET_PREVIEW_READY) setReady((times) => times + 1)
    }
    window.addEventListener("message", receive)
    return () => window.removeEventListener("message", receive)
  }, [])

  useEffect(() => {
    if (ready && message) frame.current?.contentWindow?.postMessage(message, window.location.origin)
  }, [message, ready])

  return (
    <div ref={pane} className="sheet-preview">
      <div className="sheet-preview__device" style={{ width: width * scale }}>
        <iframe
          ref={frame}
          className="sheet-preview__frame"
          title={title}
          src={`/${lng}/sheet-preview`}
          style={{ width, height: size.height / scale, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  )
}
