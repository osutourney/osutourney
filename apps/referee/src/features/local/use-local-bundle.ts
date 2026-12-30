import { useEffect, useState } from "react"
import type { LocalEditionBundle } from "../../lib/local/schema"
import { getLocalBundle, subscribeLocalStore } from "../../lib/local/store"

export function useLocalBundle(editionId: string): LocalEditionBundle | null {
  const [bundle, setBundle] = useState<LocalEditionBundle | null>(() =>
    getLocalBundle(editionId),
  )

  useEffect(() => {
    const sync = () => setBundle(getLocalBundle(editionId))
    sync()
    return subscribeLocalStore(sync)
  }, [editionId])

  return bundle
}
