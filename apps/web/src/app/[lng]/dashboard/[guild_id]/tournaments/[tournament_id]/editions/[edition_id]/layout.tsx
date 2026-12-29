"use client"

import { Button, EmptyState, LoadingState } from "@osutourney/ui"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useEffect, type ReactNode } from "react"
import { NoAccess } from "@/components/no-access"
import { useEditionAccess } from "@/features/dashboard/use-edition-access"
import { useEditionModules } from "@/features/dashboard/use-edition-modules"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import {
  isSurfaceAllowed,
  surfaceForSegment,
  visibleEditionSurfaces,
} from "@/features/dashboard/edition-surfaces"
import { canAny } from "@/lib/staff-access"

/**
 * Role gate for every edition page: each staff role only reaches the surfaces
 * it uses. The edition root sends people to their first allowed surface. The
 * API guards stay the authority; this only shapes what the UI offers.
 */
export default function EditionLayout({ children }: { children: ReactNode }) {
  const { lng, guild_id, tournament_id, edition_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
  }>()
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useSiteI18n(lng)
  const { access, isLoading, forbidden, error, refetch } = useEditionAccess(edition_id)
  const { modules, isLoading: modulesLoading } = useEditionModules(edition_id, tournament_id)
  // Keep the edition room subscribed while any edition page is mounted so
  // navigations do not drop refs to 0 and tear down the socket.
  useEditionRealtime(edition_id, [])

  const tournamentHref = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}`
  const editionBase = `${tournamentHref}/editions/${edition_id}`
  const segment = pathname.slice(editionBase.length).split("/").filter(Boolean)[0]
  const landing = visibleEditionSurfaces(access, modules)[0]

  useEffect(() => {
    if (segment || !landing) return
    router.replace(`${editionBase}/${landing.segment}`)
  }, [editionBase, landing, router, segment])

  if (isLoading || modulesLoading) return <LoadingState />
  if (forbidden) return <NoAccess variant="notStaff" backHref={`${tournamentHref}/editions`} />
  if (error) {
    return (
      <EmptyState title={t("dashboard:access.loadFailed")}>
        <Button variant="outline" onClick={() => refetch()}>
          {t("dashboard:list.retry")}
        </Button>
      </EmptyState>
    )
  }

  if (!segment) {
    if (landing) return <LoadingState />
    return (
      <EmptyState
        title={t("dashboard:access.welcomeTitle")}
        description={t("dashboard:access.welcomeBody")}
      />
    )
  }

  const surface = surfaceForSegment(segment)
  // Routes that are not sidebar surfaces (legacy or secondary) stay host-only.
  const allowed = surface
    ? isSurfaceAllowed(surface, access, modules)
    : canAny(access, ["manageAll"])
  if (!allowed) return <NoAccess backHref={`${tournamentHref}/editions`} />

  return children
}
