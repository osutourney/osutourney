import { useQuery } from "@tanstack/react-query"
import { useMemo, type CSSProperties } from "react"
import { editionThemeStyle } from "../../lib/edition-theme"
import { isLocalEditionId } from "../../lib/local/client"
import type { OpenMatchTab } from "../../lib/match-tabs"
import type { RefereeRemoteClient, StaffEdition, StaffTournament } from "../../lib/remote-api"

type ShellThemeInput = {
  accessToken: string
  remote: RefereeRemoteClient
  localClient: RefereeRemoteClient
  activeTabId: string
  activeMatchTab: OpenMatchTab | undefined
  selectedEdition: { edition: StaffEdition; tournament?: StaffTournament } | null
}

/** Colors of the edition on screen: the active match tab first, then the selected edition. */
export function useShellTheme({
  accessToken,
  remote,
  localClient,
  activeTabId,
  activeMatchTab,
  selectedEdition,
}: ShellThemeInput) {
  const themedEdition = () => {
    if (activeTabId !== "home" && activeMatchTab) return String(activeMatchTab.edition.id)
    return selectedEdition ? String(selectedEdition.edition.id) : null
  }
  const editionThemeId = themedEdition()

  const themeClient =
    editionThemeId && isLocalEditionId(editionThemeId) ? localClient : remote

  const editionThemeQuery = useQuery({
    queryKey: ["ref-edition", editionThemeId ?? "", isLocalEditionId(editionThemeId ?? "") ? "local" : "remote"],
    queryFn: () => themeClient.getEdition(String(editionThemeId)),
    enabled: Boolean(accessToken && editionThemeId),
    staleTime: 60_000,
  })

  const shellThemeStyle = useMemo(() => {
    if (!editionThemeId) return undefined
    const edition =
      editionThemeQuery.data ??
      activeMatchTab?.edition ??
      selectedEdition?.edition
    if (!edition) return undefined
    return editionThemeStyle({
      edition,
      tournament: edition.tournament ?? selectedEdition?.tournament,
    }) as CSSProperties
  }, [
    editionThemeId,
    editionThemeQuery.data,
    activeMatchTab?.edition,
    selectedEdition?.edition,
    selectedEdition?.tournament,
  ])

  return { shellThemeStyle, loadedEdition: editionThemeQuery.data }
}
