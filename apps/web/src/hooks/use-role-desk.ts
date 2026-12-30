"use client"

import type { StaffAccess } from "@osutourney/contracts/staff-access"
import { useCallback, useEffect, useMemo, useState } from "react"
import { roleDesks, type RoleDeskKey } from "@/lib/role-desks"

const STORAGE_KEY = "ot-role-desk"

function stored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    // Storage blocked: the choice just lasts for this visit.
    return null
  }
}

/** The desk the user is working at; remembered in this browser. */
export function useRoleDesk(access: StaffAccess | null | undefined) {
  const desks = useMemo(() => roleDesks(access), [access])
  const [chosen, setChosen] = useState<string | null>(null)

  useEffect(() => setChosen(stored()), [])

  const desk = desks.find((key) => key === chosen) ?? desks[0] ?? null
  const choose = useCallback((next: RoleDeskKey) => {
    setChosen(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Same as above: not remembering it is fine.
    }
  }, [])

  return { desks, desk, choose }
}
