"use client"

import {
  editionPortalSchema,
  type EditionPortalDto,
  type PortalBlockDto,
  type PortalPageDto,
} from "@osutourney/contracts"
import { PortalPageRenderer } from "@osutourney/portal"
import { PortalDataProvider } from "@/features/portal-data/portal-data-provider"
import { collectionStarter, DATA_SOURCE_STARTERS } from "./portal-data-starters"
import {
  Button,
  Checkbox,
  Combobox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  IconButton,
  Input,
  LoadingState,
  Stack,
  Text,
  Textarea,
  Toolbar,
  cn,
} from "@osutourney/ui"
import { FormField } from "@/components/form-field"
import {
  IconArrowDown,
  IconArrowLeft,
  IconArrowUp,
  IconChevronRight,
  IconCopy,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconGripVertical,
  IconLayersSubtract,
  IconPlus,
  IconPuzzle,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type DragEvent } from "react"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import {
  getEdition,
  getEditionPortal,
  getTournament,
  getTournamentPortal,
  patchEditionPortal,
  patchTournamentPortal,
} from "@/features/dashboard/api"
import {
  humanizeOptionLabel,
  normalizeOpsRows,
} from "@/features/ops/ops-rows"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { withPortalPreview } from "@/lib/portal-preview"
import {
  editionModules,
  editionThemeStyle,
  hiddenPortalBlockTypes,
} from "@/lib/edition-portal-theme"
import { portalBlockIcon } from "./portal-block-icons"
import { PortalBlockInspector } from "./portal-block-panel"
import {
  BlockContextMenuItems,
  LibraryContextMenuItems,
  PageContextMenuItems,
  PortalContextMenuShell,
} from "./portal-context-menu"
import {
  emptyBlock,
  LIBRARY_GROUPS,
  LIBRARY_TYPES,
  libraryBlockModule,
  newId,
  type LibraryBlockType,
} from "./portal-library"
import { renderPortalModule } from "./portal-module-registry"
import { PortalComponentsPanel } from "./portal-components-panel"
import { PortalThemePanel } from "./portal-theme-panel"
import {
  blockTrail,
  cloneBlockDeep,
  findBlock,
  flattenBlocks,
  insertBlock,
  moveBlock,
  removeBlock,
  siblingMove,
  uniquifyPortalPages,
  updateBlock,
  type BlockDropLocation,
} from "./portal-tree"
import { listEditionDivisions } from "@/features/divisions/api"
import "./portal-editor.css"

const PORTAL_LIBRARY_MIME = "application/x-osutourney-portal-library"
const PORTAL_BLOCK_MIME = "application/x-osutourney-portal-block"

function slugifyPageTitle(value: string) {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64) || "page"
  )
}

function parseSeoKeywords(raw: string): string[] | undefined {
  const tags = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.slice(0, 40))
    .slice(0, 16)
  return tags.length ? tags : undefined
}

function formatSeoKeywords(tags: string[] | undefined): string {
  return tags?.length ? tags.join(", ") : ""
}

function allowDrop(e: DragEvent) {
  const types = e.dataTransfer.types
  return types.includes(PORTAL_LIBRARY_MIME) || types.includes(PORTAL_BLOCK_MIME)
}

function sameDropLocation(a: BlockDropLocation | null, b: BlockDropLocation) {
  return a?.parentId === b.parentId && a.index === b.index
}

export function PortalEditor({
  edition_id,
  scope = "edition",
}: {
  edition_id?: string
  scope?: "edition" | "tournament"
}) {
  const { t } = useSiteI18n()
  const { lng, tournament_id, guild_id } = useParams<{
    lng: string
    tournament_id: string
    guild_id: string
  }>()
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const isTournamentScope = scope === "tournament"

  const query = useQuery({
    queryKey: isTournamentScope
      ? ["tournament-portal", tournament_id]
      : ["edition-portal", edition_id],
    queryFn: () =>
      isTournamentScope
        ? getTournamentPortal(String(tournament_id))
        : getEditionPortal(String(edition_id)),
    enabled: isTournamentScope ? Boolean(tournament_id) : Boolean(edition_id),
  })
  const edition = useQuery({
    queryKey: ["dash-edition", edition_id],
    queryFn: () => getEdition(String(edition_id)),
    enabled: Boolean(edition_id) && !isTournamentScope,
    staleTime: 60_000,
  })
  const tournament = useQuery({
    queryKey: ["dash-tournament", String(isTournamentScope ? tournament_id : edition.data?.tournament_id ?? "")],
    queryFn: () => getTournament(String(isTournamentScope ? tournament_id : edition.data?.tournament_id ?? "")),
    enabled: isTournamentScope
      ? Boolean(tournament_id)
      : Boolean(edition.data?.tournament_id),
    staleTime: 60_000,
  })
  const tournamentPortal = useQuery({
    queryKey: ["tournament-portal", tournament_id, "for-edition-copy"],
    queryFn: () => getTournamentPortal(String(tournament_id)),
    enabled: !isTournamentScope && Boolean(tournament_id),
    staleTime: 60_000,
  })
  const tournamentComponents = useMemo(() => {
    if (isTournamentScope) return []
    const parsed = editionPortalSchema.safeParse(tournamentPortal.data ?? { pages: [] })
    return parsed.success ? parsed.data.components ?? [] : []
  }, [isTournamentScope, tournamentPortal.data])

  useEffect(() => {
    if (query.isError) notify.error(query.error)
  }, [query.isError, query.error, notify])
  const divisions = useQuery({
    queryKey: ["division-assignment", "divisions", edition_id],
    queryFn: () => listEditionDivisions(String(edition_id)),
    enabled: Boolean(edition_id) && !isTournamentScope,
  })

  const initial = useMemo(() => {
    const raw = query.data ?? { pages: [] }
    const parsed = editionPortalSchema.safeParse(raw)
    if (parsed.success) return parsed.data as EditionPortalDto
    const repaired = editionPortalSchema.safeParse({
      ...raw,
      pages: uniquifyPortalPages(raw.pages),
    })
    if (repaired.success) return repaired.data as EditionPortalDto
    return { pages: [], components: [] }
  }, [query.data])

  const divisionOptions = useMemo(() => {
    return normalizeOpsRows(divisions.data).map((row) => ({
      value: String(row.id),
      label: String(row.name ?? humanizeOptionLabel(String(row.slug ?? row.id))),
    }))
  }, [divisions.data])

  const [portal, setPortal] = useState<EditionPortalDto | null>(null)
  const draft = portal ?? initial
  const dirty = portal !== null
  const [pageIndex, setPageIndex] = useState(0)
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null)
  const [leftTab, setLeftTab] = useState<"elements" | "layers" | "components" | "data">("elements")
  const [inspectorTab, setInspectorTab] = useState<"design" | "style">("design")
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "tablet" | "mobile">("desktop")
  const [canvasMode, setCanvasMode] = useState<"edit" | "page">("edit")
  const [libraryDragging, setLibraryDragging] = useState(false)
  const [dragBlockId, setDragBlockId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<BlockDropLocation | null>(null)
  const [collapsedLayerIds, setCollapsedLayerIds] = useState<Record<string, boolean>>({})
  const [masterEdit, setMasterEdit] = useState<{
    componentId: string
    variantId?: string
  } | null>(null)
  const [addPageOpen, setAddPageOpen] = useState(false)
  const [newPageTitle, setNewPageTitle] = useState("")
  const [newPageSlug, setNewPageSlug] = useState("")
  const [newPageSlugTouched, setNewPageSlugTouched] = useState(false)

  const pages = draft.pages ?? []
  const page = pages[pageIndex]
  const components = draft.components ?? []
  const editingComponent = masterEdit
    ? components.find((item) => item.id === masterEdit.componentId) ?? null
    : null
  const editingMaster = editingComponent
    ? masterEdit?.variantId
      ? editingComponent.variants.find((variant) => variant.id === masterEdit.variantId)?.master
        ?? editingComponent.master
      : editingComponent.master
    : null
  const pageBlocks = page?.blocks ?? []
  const blocks = editingMaster ? [editingMaster] : pageBlocks

  const selectedPath = selectedBlockId ? findBlock(blocks, selectedBlockId) : null
  const selectedBlock = selectedPath?.block ?? null
  const selectedSiblings = selectedPath?.parentId
    ? findBlock(blocks, selectedPath.parentId)?.block.children ?? []
    : blocks
  const selectionTrail = selectedBlockId ? blockTrail(blocks, selectedBlockId) : []
  const backHref = isTournamentScope
    ? `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions`
    : `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}/settings`

  function selectBlock(id: string | null) {
    setSelectedBlockId(id)
    if (id) {
      setInspectorTab("design")
      setLeftTab("layers")
    }
  }

  function editComponentMaster(componentId: string, variantId?: string) {
    const component = components.find((item) => item.id === componentId)
    if (!component) return
    const master = variantId
      ? component.variants.find((variant) => variant.id === variantId)?.master ?? component.master
      : component.master
    setMasterEdit({ componentId, variantId })
    setSelectedBlockId(master.id)
    setInspectorTab("design")
    setLeftTab("layers")
    setCanvasMode("edit")
  }

  function stopEditingComponentMaster() {
    setMasterEdit(null)
    setSelectedBlockId(null)
  }

  const moduleFlags = useMemo(
    () =>
      editionModules({
        ...(edition.data ?? {}),
        tournament: tournament.data ?? undefined,
        portal: draft,
      } as Record<string, unknown>),
    [draft, edition.data, tournament.data],
  )
  const hiddenBlockTypes = useMemo(
    () => hiddenPortalBlockTypes(moduleFlags),
    [moduleFlags],
  )

  const mediaSource = useMemo(() => {
    const bag = { ...(query.data ?? {}), ...(draft as Record<string, unknown>) }
    const settings = (tournament.data?.settings ?? {}) as Record<string, unknown>
    const pick = (...values: unknown[]) => {
      for (const value of values) {
        if (typeof value === "string" && value.trim().length > 0) return value
      }
      return null
    }
    return {
      icon: pick(bag.icon, settings.icon, tournament.data?.logoUrl),
      cover: pick(bag.cover, settings.cover),
      banner: pick(bag.banner, settings.banner),
      favicon: pick(bag.favicon, settings.favicon),
      mediaLibrary: bag.mediaLibrary,
    }
  }, [draft, query.data, tournament.data])

  const publicPreviewHref = withPortalPreview(
    isTournamentScope
      ? `/${lng}/tournaments/${tournament_id}`
      : `/${lng}/tournaments/${tournament_id}/editions/${edition_id}`,
    true,
  )
  const pagePreviewHref = !isTournamentScope && page
    ? withPortalPreview(
        `/${lng}/tournaments/${tournament_id}/editions/${edition_id}/pages/${page.slug}`,
        true,
      )
    : publicPreviewHref
  const blockLabel = useCallback(
    (type: PortalBlockDto["type"]) => {
      if ((LIBRARY_TYPES as readonly string[]).includes(type)) {
        return t(`dashboard:portal.blockTypes.${type}`)
      }
      return type
    },
    [t],
  )

  useEffect(() => {
    const clear = () => {
      setLibraryDragging(false)
      setDragBlockId(null)
      setDropTarget(null)
    }
    window.addEventListener("dragend", clear)
    return () => window.removeEventListener("dragend", clear)
  }, [])

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  const save = useMutation({
    mutationFn: async () => {
      const merged = {
        ...query.data,
        ...draft,
        pages: draft.pages,
        theme: draft.theme,
      }
      if (isTournamentScope) return patchTournamentPortal(String(tournament_id), merged)
      return patchEditionPortal(String(edition_id), merged)
    },
    onSuccess: () => {
      notify.success(t("dashboard:portal.saved"))
      setPortal(null)
      void qc.invalidateQueries({
        queryKey: isTournamentScope
          ? ["tournament-portal", tournament_id]
          : ["edition-portal", edition_id],
      })
    },
    onError: (e) => notify.error(e),
  })

  function updatePages(next: PortalPageDto[]) {
    const ordered = next.map((p, order) => ({ ...p, order }))
    setPortal({ ...draft, pages: ordered })
  }

  function updatePage(patch: Partial<PortalPageDto>) {
    if (!page) return
    const safePatch = page.kind === "system"
      ? {
          ...patch,
          slug: page.slug,
          kind: page.kind,
          systemKey: page.systemKey,
        }
      : patch
    const next = pages.map((p, i) => (i === pageIndex ? { ...p, ...safePatch } : p))
    updatePages(next)
  }

  function openAddPageDialog() {
    const n = pages.length + 1
    const title = t("dashboard:portal.newPageTitle", { n: String(n) })
    setNewPageTitle(title)
    setNewPageSlug(slugifyPageTitle(title))
    setNewPageSlugTouched(false)
    setAddPageOpen(true)
  }

  function createPageFromDialog() {
    const title = newPageTitle.trim() || t("dashboard:portal.newPageTitle", { n: String(pages.length + 1) })
    let slug = slugifyPageTitle(newPageSlug.trim() || title)
    const used = new Set(pages.map((p) => p.slug))
    if (used.has(slug)) {
      let i = 2
      while (used.has(`${slug}-${i}`)) i += 1
      slug = `${slug}-${i}`.slice(0, 64)
    }
    const nextIndex = pages.length
    updatePages([
      ...pages,
      {
        id: newId("page"),
        slug,
        title: title.slice(0, 128),
        published: false,
        order: pages.length,
        kind: "custom",
        blocks: [],
      },
    ])
    setPageIndex(nextIndex)
    setSelectedBlockId(null)
    setAddPageOpen(false)
  }

  function movePage(from: number, direction: -1 | 1) {
    const to = from + direction
    if (to < 0 || to >= pages.length) return
    const next = [...pages]
    const a = next[from]!
    const b = next[to]!
    next[from] = b
    next[to] = a
    updatePages(next)
    setPageIndex(to)
  }

  function duplicatePage(index: number) {
    const source = pages[index]
    if (!source) return
    const sourceWithoutSystemKey = { ...source }
    delete sourceWithoutSystemKey.systemKey
    const copy: PortalPageDto = {
      ...sourceWithoutSystemKey,
      id: newId("page"),
      slug: `${source.slug}-copy`,
      title: `${source.title} (copy)`,
      published: false,
      kind: "custom",
      order: pages.length,
      blocks: (source.blocks ?? []).map((block) => cloneBlockDeep(block, newId)),
    }
    updatePages([...pages, copy])
    setPageIndex(pages.length)
    setSelectedBlockId(null)
  }

  async function deletePage(index: number) {
    if (pages.length <= 1) {
      notify.error(t("dashboard:portal.cannotDeleteLastPage"))
      return
    }
    const target = pages[index]
    if (!target) return
    if (target.kind === "system") return
    const ok = await feedback.confirm({
      title: t("dashboard:portal.deletePage"),
      description: t("dashboard:portal.deletePageHint", { title: target.title }),
      destructive: true,
    })
    if (!ok) return
    const next = pages.filter((_, i) => i !== index)
    updatePages(next)
    setPageIndex(Math.min(index, next.length - 1))
    setSelectedBlockId(null)
  }

  function mergeMediaLibrary(portalPayload: Record<string, unknown>) {
    setPortal({
      ...draft,
      ...(portalPayload as EditionPortalDto),
      pages: draft.pages,
      theme: draft.theme,
    })
    void qc.invalidateQueries({
      queryKey: isTournamentScope
        ? ["tournament-portal", tournament_id]
        : ["edition-portal", edition_id],
    })
  }

  const mediaOwnerId = isTournamentScope
    ? String(tournament_id ?? "")
    : String(edition_id ?? "")
  const mediaScope = isTournamentScope ? "tournament" as const : "edition" as const

  function updateBlocks(next: PortalBlockDto[]) {
    if (masterEdit) {
      const nextMaster = next[0]
      if (!nextMaster) return
      setPortal({
        ...draft,
        components: components.map((item) => {
          if (item.id !== masterEdit.componentId) return item
          if (masterEdit.variantId) {
            return {
              ...item,
              variants: item.variants.map((variant) =>
                variant.id === masterEdit.variantId
                  ? { ...variant, master: nextMaster }
                  : variant,
              ),
            }
          }
          return { ...item, master: nextMaster }
        }),
      })
    } else {
      updatePage({ blocks: next })
    }
    if (selectedBlockId && !flattenBlocks(next).some((b) => b.id === selectedBlockId)) {
      setSelectedBlockId(null)
    }
  }

  function moduleAllowsBlock(type: LibraryBlockType): boolean {
    const key = libraryBlockModule(type)
    return !key || moduleFlags[key]
  }

  function insertLibraryBlock(type: LibraryBlockType, location: BlockDropLocation) {
    if (!moduleAllowsBlock(type)) return
    const block = emptyBlock(type)
    updateBlocks(insertBlock(blocks, location.parentId, location.index, block))
    selectBlock(block.id)
    setCanvasMode("edit")
  }

  function handleDropAt(location: BlockDropLocation, e: DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    setDropTarget(null)
    setLibraryDragging(false)
    setDragBlockId(null)

    const libRaw = e.dataTransfer.getData(PORTAL_LIBRARY_MIME)
    if (libRaw) {
      try {
        const { type } = JSON.parse(libRaw) as { type: LibraryBlockType }
        if (LIBRARY_TYPES.includes(type) && moduleAllowsBlock(type)) {
          insertLibraryBlock(type, location)
        }
      } catch {
        /* ignore */
      }
      return
    }

    const blockRaw = e.dataTransfer.getData(PORTAL_BLOCK_MIME)
    if (!blockRaw) return
    try {
      const { id } = JSON.parse(blockRaw) as { id: string }
      if (id) updateBlocks(moveBlock(blocks, id, location))
    } catch {
      /* ignore */
    }
  }

  function onDropZoneDragOver(location: BlockDropLocation, e: DragEvent) {
    if (!allowDrop(e)) return
    e.preventDefault()
    e.stopPropagation()
    const types = [...e.dataTransfer.types]
    e.dataTransfer.dropEffect = types.includes(PORTAL_LIBRARY_MIME) ? "copy" : "move"
    setDropTarget(location)
  }

  async function confirmDeleteBlock(id: string) {
    const target = findBlock(blocks, id)?.block
    const ok = await feedback.confirm({
      title: t("dashboard:portal.deleteBlock"),
      description: target?.type === "box" || target?.type === "collection"
        ? t("dashboard:portal.deleteBoxHint")
        : t("dashboard:common.delete"),
      destructive: true,
    })
    if (!ok) return
    updateBlocks(removeBlock(blocks, id))
  }

  function duplicateBlockById(id: string) {
    const path = findBlock(blocks, id)
    if (!path) return
    const copy = cloneBlockDeep(path.block, newId)
    updateBlocks(insertBlock(blocks, path.parentId, path.index + 1, copy))
    selectBlock(copy.id)
  }

  function siblingCount(path: NonNullable<ReturnType<typeof findBlock>>) {
    if (!path.parentId) return blocks.length
    const parent = findBlock(blocks, path.parentId)?.block
    return (parent?.type === "box" || parent?.type === "collection") && Array.isArray(parent.children)
      ? parent.children.length
      : 0
  }

  function displayBlockLabel(block: PortalBlockDto) {
    const custom = typeof block.name === "string" ? block.name.trim() : ""
    return custom || blockLabel(block.type)
  }

  async function renameBlock(id: string) {
    const path = findBlock(blocks, id)
    if (!path) return
    const next = await feedback.prompt({
      title: t("dashboard:portal.ctxRename"),
      description: t("dashboard:portal.ctxRenameHint"),
      defaultValue: path.block.name ?? "",
      placeholder: blockLabel(path.block.type),
      confirmLabel: t("dashboard:common.save"),
      cancelLabel: t("dashboard:common.cancel"),
    })
    if (next === null) return
    const trimmed = next.trim().slice(0, 64)
    updateBlocks(
      updateBlock(blocks, id, (block) => ({
        ...block,
        name: trimmed || undefined,
      })),
    )
  }

  function detachInstance(id: string) {
    const path = findBlock(blocks, id)
    if (!path || path.block.type !== "instance") return
    const props = path.block.props as { componentId?: string; variantId?: string }
    const component = components.find((item) => item.id === props.componentId)
    if (!component) return
    const master = props.variantId
      ? component.variants.find((variant) => variant.id === props.variantId)?.master ?? component.master
      : component.master
    const detached = cloneBlockDeep(master, newId)
    detached.id = id
    detached.name = path.block.name ?? component.name
    updateBlocks(updateBlock(blocks, id, () => detached))
    selectBlock(id)
  }

  function blockMenuItems(blockId: string, opts?: { includeSelect?: boolean }) {
    const path = findBlock(blocks, blockId)
    if (!path) return null
    const total = siblingCount(path)
    return (
      <BlockContextMenuItems
        t={t}
        canMoveUp={path.index > 0}
        canMoveDown={path.index < total - 1}
        onSelect={opts?.includeSelect
          ? () => {
              selectBlock(blockId)
              setCanvasMode("edit")
              setInspectorTab("design")
            }
          : undefined}
        onRename={() => void renameBlock(blockId)}
        onDetach={path.block.type === "instance" ? () => detachInstance(blockId) : undefined}
        onMoveUp={() => updateBlocks(siblingMove(blocks, blockId, -1))}
        onMoveDown={() => updateBlocks(siblingMove(blocks, blockId, 1))}
        onDuplicate={() => duplicateBlockById(blockId)}
        onDelete={() => void confirmDeleteBlock(blockId)}
      />
    )
  }

  async function discardChanges() {
    if (!dirty) return
    const ok = await feedback.confirm({
      title: t("dashboard:portal.discard"),
      description: t("dashboard:portal.discardHint"),
      destructive: true,
    })
    if (!ok) return
    setPortal(null)
    setSelectedBlockId(null)
    setInspectorTab("design")
  }

  function renderDropZone(location: BlockDropLocation, empty = false) {
    return (
      <div
        className={cn(
          "portal-editor__drop-zone",
          empty && "portal-editor__drop-zone--empty",
          sameDropLocation(dropTarget, location) && "is-drop-target",
        )}
        onDragOver={(e) => onDropZoneDragOver(location, e)}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(e) => handleDropAt(location, e)}
        aria-hidden={!empty}
      >
        {empty ? <Text muted>{t("dashboard:portal.emptyHint")}</Text> : null}
      </div>
    )
  }

  function renderEditableBlocks(list: PortalBlockDto[], parentId: string | null) {
    if (!page) return null
    if (list.length === 0) {
      return renderDropZone({ parentId, index: 0 }, true)
    }

    return (
      <>
        {list.map((block, index) => {
          const children = (block.type === "box" || block.type === "collection") && Array.isArray(block.children)
            ? block.children
            : []
          const menu = blockMenuItems(block.id)
          return (
            <div key={block.id} className="portal-editor__block-slot">
              {renderDropZone({ parentId, index })}
              <PortalContextMenuShell
                label={displayBlockLabel(block)}
                menu={menu}
              >
                <div
                  className={cn(
                    "portal-editor__block",
                    (block.type === "box" || block.type === "collection") && "portal-editor__block--box",
                    selectedBlockId === block.id && "is-selected",
                    dragBlockId === block.id && "is-dragging",
                  )}
                  onClick={(e) => {
                    e.stopPropagation()
                    selectBlock(block.id)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.stopPropagation()
                      selectBlock(block.id)
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <div className="portal-editor__block-chrome">
                    <button
                      type="button"
                      className="portal-editor__block-handle"
                      draggable
                      aria-label={t("dashboard:portal.dragHint")}
                      onDragStart={(e) => {
                        e.stopPropagation()
                        e.dataTransfer.setData(
                          PORTAL_BLOCK_MIME,
                          JSON.stringify({ id: block.id }),
                        )
                        e.dataTransfer.effectAllowed = "move"
                        setDragBlockId(block.id)
                      }}
                      onDragEnd={() => setDragBlockId(null)}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <IconGripVertical size={16} aria-hidden />
                    </button>
                    <span className="portal-editor__block-label">
                      {portalBlockIcon(block.type)}
                      {displayBlockLabel(block)}
                    </span>
                  </div>
                  {block.type === "box" || block.type === "collection" ? (
                    <div
                      className="portal-editor__box-children"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {renderEditableBlocks(children, block.id)}
                    </div>
                  ) : (
                    <div className="portal-editor__block-body">
                      <PortalPageRenderer
                        page={{ ...page, blocks: [block] }}
                        hiddenBlockTypes={hiddenBlockTypes}
                        t={t}
                        breakpoint={previewDevice}
                        components={components}
                        renderModule={(ctx) =>
                          renderPortalModule(ctx, {
                            mode: "editor",
                            lng,
                            tournamentId: String(tournament_id),
                            editionId: String(edition_id ?? ""),
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              </PortalContextMenuShell>
            </div>
          )
        })}
        {renderDropZone({ parentId, index: list.length })}
      </>
    )
  }

  function renderOutline(list: PortalBlockDto[]) {
    return (
      <ul className="portal-editor__outline-list">
        {list.map((block) => {
          const children = (block.type === "box" || block.type === "collection") && Array.isArray(block.children)
            ? block.children
            : []
          const menu = blockMenuItems(block.id, { includeSelect: true })
          const collapsed = Boolean(collapsedLayerIds[block.id])
          return (
            <li key={block.id} className="portal-editor__outline-item">
              <PortalContextMenuShell
                label={displayBlockLabel(block)}
                menu={menu}
              >
                <button
                  type="button"
                  className={cn(
                    "portal-editor__outline-button",
                    selectedBlockId === block.id && "is-active",
                  )}
                  onClick={() => {
                    selectBlock(block.id)
                    setCanvasMode("edit")
                  }}
                >
                  {children.length ? (
                    <span
                      className="portal-editor__outline-chevron-hit"
                      role="presentation"
                      onClick={(e) => {
                        e.stopPropagation()
                        setCollapsedLayerIds((prev) => ({
                          ...prev,
                          [block.id]: !prev[block.id],
                        }))
                      }}
                    >
                      <IconChevronRight
                        size={14}
                        className={cn(
                          "portal-editor__outline-chevron",
                          !collapsed && "is-open",
                        )}
                        aria-hidden
                      />
                    </span>
                  ) : (
                    <span className="portal-editor__outline-spacer" aria-hidden />
                  )}
                  <span className="portal-editor__outline-icon">{portalBlockIcon(block.type)}</span>
                  <span className="portal-editor__outline-label">{displayBlockLabel(block)}</span>
                </button>
              </PortalContextMenuShell>
              {children.length && !collapsed ? renderOutline(children) : null}
            </li>
          )
        })}
      </ul>
    )
  }

  const themeStyle = useMemo((): CSSProperties => {
    const editionBag = {
      ...(edition.data ?? {}),
      portal: draft,
      tournament: tournament.data ?? undefined,
    }
    return editionThemeStyle(editionBag) as CSSProperties
  }, [draft, edition.data, tournament.data])

  if (query.isLoading) return <LoadingState>{t("dashboard:portal.loading")}</LoadingState>

  return (
    <div className="portal-editor portal-editor--fullscreen">
      <header className="portal-editor__topbar">
        <div className="portal-editor__topbar-start">
          <Button size="sm" variant="ghost" render={<Link href={backHref} />}>
            <IconArrowLeft size={16} aria-hidden />
            {t("dashboard:portal.back")}
          </Button>
          {page ? (
            <div className="portal-editor__page-switcher">
              <Combobox
                className="portal-editor__page-select"
                strict
                value={page.title}
                onValueChange={(next) => {
                  const index = pages.findIndex((p) => p.title === next)
                  if (index < 0 || index === pageIndex) return
                  setPageIndex(index)
                  setSelectedBlockId(null)
                }}
                options={pages.map((p) => ({ value: p.id, label: p.title }))}
                placeholder={t("dashboard:portal.pagesSearch")}
                emptyText={t("dashboard:portal.pagesEmpty")}
                aria-label={t("dashboard:portal.pages")}
              />
              <IconButton
                size="icon-sm"
                variant="ghost"
                aria-label={t("dashboard:portal.addPage")}
                onClick={openAddPageDialog}
              >
                <IconPlus aria-hidden />
              </IconButton>
            </div>
          ) : (
            <Button size="sm" variant="secondary" onClick={openAddPageDialog}>
              <IconPlus size={16} aria-hidden />
              {t("dashboard:portal.addPage")}
            </Button>
          )}
        </div>
        <div className="portal-editor__topbar-center">
          <div className="portal-editor__device-toggle">
            <Button
              size="sm"
              variant={canvasMode === "edit" ? "default" : "ghost"}
              onClick={() => setCanvasMode("edit")}
            >
              {t("dashboard:portal.modeEdit")}
            </Button>
            <Button
              size="sm"
              variant={canvasMode === "page" ? "default" : "ghost"}
              onClick={() => {
                setCanvasMode("page")
                setSelectedBlockId(null)
              }}
            >
              {t("dashboard:portal.modePage")}
            </Button>
          </div>
          <div className="portal-editor__device-toggle">
            <IconButton
              size="icon-sm"
              variant={previewDevice === "desktop" ? "default" : "ghost"}
              onClick={() => setPreviewDevice("desktop")}
              aria-label={t("dashboard:portal.breakpointDesktop")}
            >
              <IconDeviceDesktop aria-hidden />
            </IconButton>
            <IconButton
              size="icon-sm"
              variant={previewDevice === "tablet" ? "default" : "ghost"}
              onClick={() => setPreviewDevice("tablet")}
              aria-label={t("dashboard:portal.breakpointTablet")}
            >
              <IconDeviceTablet aria-hidden />
            </IconButton>
            <IconButton
              size="icon-sm"
              variant={previewDevice === "mobile" ? "default" : "ghost"}
              onClick={() => setPreviewDevice("mobile")}
              aria-label={t("dashboard:portal.breakpointMobile")}
            >
              <IconDeviceMobile aria-hidden />
            </IconButton>
          </div>
        </div>
        <div className="portal-editor__topbar-end">
          {dirty ? (
            <Text muted className="portal-editor__dirty-chip">
              {t("dashboard:portal.unsaved")}
            </Text>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            render={<Link href={pagePreviewHref} target="_blank" rel="noreferrer" />}
          >
            {t("dashboard:portal.previewPage")}
          </Button>
          <Button size="sm" variant="outline" disabled={!dirty} onClick={() => void discardChanges()}>
            {t("dashboard:portal.discard")}
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={!dirty} loading={save.isPending}>
            {t("dashboard:portal.save")}
          </Button>
        </div>
      </header>

      <div className="portal-editor__layout">
        <aside className="portal-editor__column portal-editor__column--library">
          <div className="portal-editor__rail-tabs" role="tablist">
            <Button
              size="sm"
              variant={leftTab === "elements" ? "default" : "ghost"}
              onClick={() => setLeftTab("elements")}
              role="tab"
              aria-selected={leftTab === "elements"}
            >
              <IconStack2 size={16} aria-hidden />
              {t("dashboard:portal.tabElements")}
            </Button>
            <Button
              size="sm"
              variant={leftTab === "layers" ? "default" : "ghost"}
              onClick={() => setLeftTab("layers")}
              role="tab"
              aria-selected={leftTab === "layers"}
            >
              <IconLayersSubtract size={16} aria-hidden />
              {t("dashboard:portal.tabLayers")}
            </Button>
            <Button
              size="sm"
              variant={leftTab === "components" ? "default" : "ghost"}
              onClick={() => setLeftTab("components")}
              role="tab"
              aria-selected={leftTab === "components"}
            >
              <IconPuzzle size={16} aria-hidden />
              {t("dashboard:portal.tabComponents")}
            </Button>
            <Button
              size="sm"
              variant={leftTab === "data" ? "default" : "ghost"}
              onClick={() => setLeftTab("data")}
              role="tab"
              aria-selected={leftTab === "data"}
            >
              {t("dashboard:portal.tabData")}
            </Button>
          </div>

          {leftTab === "elements" ? (
            <div className="portal-editor__rail-scroll">
              <Text muted>{t("dashboard:portal.dragHint")}</Text>
              {LIBRARY_GROUPS.map((group) => {
                const visibleTypes = group.types.filter(moduleAllowsBlock)
                if (visibleTypes.length === 0) return null
                return (
                  <details
                    key={group.id}
                    className="portal-editor__library-group"
                    open
                  >
                    <summary className="portal-editor__library-group-summary">
                      <IconChevronRight
                        size={14}
                        className="portal-editor__section-chevron"
                        aria-hidden
                      />
                      <span>{t(`dashboard:portal.libraryGroup.${group.id}`)}</span>
                    </summary>
                    <ul className="portal-editor__library">
                      {visibleTypes.map((type) => {
                        const selectedIsBox = selectedBlock?.type === "box" || selectedBlock?.type === "collection"
                        return (
                          <li key={type}>
                            <PortalContextMenuShell
                              label={blockLabel(type)}
                              menu={(
                                <LibraryContextMenuItems
                                  t={t}
                                  onAdd={() =>
                                    insertLibraryBlock(type, {
                                      parentId: null,
                                      index: blocks.length,
                                    })
                                  }
                                  canAddInside={selectedIsBox}
                                  onAddInside={selectedIsBox && selectedBlock
                                    ? () =>
                                      insertLibraryBlock(type, {
                                        parentId: selectedBlock.id,
                                        index: Array.isArray(selectedBlock.children)
                                          ? selectedBlock.children.length
                                          : 0,
                                      })
                                    : undefined}
                                />
                              )}
                            >
                              <button
                                type="button"
                                draggable
                                className={cn(
                                  "portal-editor__library-item",
                                  `portal-editor__library-item--${group.id}`,
                                  libraryDragging && "is-dragging",
                                )}
                                title={t(`dashboard:portal.blockHints.${type}`)}
                                onDragStart={(e) => {
                                  e.dataTransfer.setData(
                                    PORTAL_LIBRARY_MIME,
                                    JSON.stringify({ type }),
                                  )
                                  e.dataTransfer.effectAllowed = "copy"
                                  setLibraryDragging(true)
                                }}
                                onDragEnd={() => setLibraryDragging(false)}
                                onClick={() =>
                                  insertLibraryBlock(type, {
                                    parentId: null,
                                    index: blocks.length,
                                  })
                                }
                              >
                                <span className="portal-editor__library-item-main">
                                  <span className="portal-editor__library-item-icon">
                                    {portalBlockIcon(type)}
                                  </span>
                                  <span>{blockLabel(type)}</span>
                                </span>
                                <span className="portal-editor__library-item-hint">
                                  {t(`dashboard:portal.blockHints.${type}`)}
                                </span>
                              </button>
                            </PortalContextMenuShell>
                          </li>
                        )
                      })}
                    </ul>
                  </details>
                )
              })}
            </div>
          ) : leftTab === "layers" ? (
            <div className="portal-editor__rail-scroll">
              <Text className="portal-editor__column-title">{t("dashboard:portal.pages")}</Text>
              <ul className="portal-editor__page-list">
                {pages.map((p, i) => (
                  <li key={p.id} className="portal-editor__page-row">
                    <PortalContextMenuShell
                      label={p.title}
                      menu={(
                        <PageContextMenuItems
                          t={t}
                          canMoveUp={i > 0}
                          canMoveDown={i < pages.length - 1}
                          canDelete={p.kind !== "system" && pages.length > 1}
                          onMoveUp={() => movePage(i, -1)}
                          onMoveDown={() => movePage(i, 1)}
                          onDuplicate={() => duplicatePage(i)}
                          onDelete={() => void deletePage(i)}
                        />
                      )}
                    >
                      <button
                        type="button"
                        className={cn(
                          "portal-editor__page-item",
                          i === pageIndex && "is-active",
                        )}
                        onClick={() => {
                          setPageIndex(i)
                          setSelectedBlockId(null)
                        }}
                      >
                        <span className="portal-editor__page-item-title">{p.title}</span>
                        <span
                          className={cn(
                            "portal-editor__badge",
                            p.published ? "is-live" : "is-draft",
                          )}
                        >
                          {p.published
                            ? t("dashboard:portal.badgeLive")
                            : t("dashboard:portal.badgeDraft")}
                        </span>
                      </button>
                    </PortalContextMenuShell>
                    <div className="portal-editor__page-actions">
                      <IconButton
                        size="icon-sm"
                        variant="ghost"
                        disabled={i === 0}
                        aria-label={t("dashboard:portal.movePageUp")}
                        onClick={() => movePage(i, -1)}
                      >
                        <IconArrowUp aria-hidden />
                      </IconButton>
                      <IconButton
                        size="icon-sm"
                        variant="ghost"
                        disabled={i >= pages.length - 1}
                        aria-label={t("dashboard:portal.movePageDown")}
                        onClick={() => movePage(i, 1)}
                      >
                        <IconArrowDown aria-hidden />
                      </IconButton>
                      <IconButton
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t("dashboard:portal.duplicatePage")}
                        onClick={() => duplicatePage(i)}
                      >
                        <IconCopy aria-hidden />
                      </IconButton>
                      {p.kind !== "system" ? (
                        <IconButton
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("dashboard:portal.deletePage")}
                          disabled={pages.length <= 1}
                          onClick={() => void deletePage(i)}
                        >
                          <IconTrash aria-hidden />
                        </IconButton>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
              <Button size="sm" variant="secondary" onClick={openAddPageDialog}>
                <IconPlus size={16} aria-hidden />
                {t("dashboard:portal.addPage")}
              </Button>

              <Text className="portal-editor__column-title">{t("dashboard:portal.layers")}</Text>
              {selectionTrail.length ? (
                <nav className="portal-editor__breadcrumb" aria-label={t("dashboard:portal.layers")}>
                  <button
                    type="button"
                    className="portal-editor__breadcrumb-item"
                    onClick={() => setSelectedBlockId(null)}
                  >
                    {page?.title ?? t("dashboard:portal.pages")}
                  </button>
                  {selectionTrail.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      className={cn(
                        "portal-editor__breadcrumb-item",
                        node.id === selectedBlockId && "is-active",
                      )}
                      onClick={() => selectBlock(node.id)}
                    >
                      {displayBlockLabel(node)}
                    </button>
                  ))}
                </nav>
              ) : null}
              {blocks.length ? (
                renderOutline(blocks)
              ) : (
                <Text muted>{t("dashboard:portal.noBlocks")}</Text>
              )}
            </div>
          ) : leftTab === "data" ? (
            <div className="portal-editor__rail-scroll">
              <Text muted>{t("dashboard:portal.dataHint")}</Text>
              <ul className="portal-editor__library">
                {DATA_SOURCE_STARTERS.map((entry) => (
                  <li key={entry.source}>
                    <button
                      type="button"
                      className="portal-editor__library-item portal-editor__library-item--layout"
                      onClick={() => {
                        if (masterEdit) return
                        const block = collectionStarter(entry.source, { live: entry.live })
                        updateBlocks(insertBlock(blocks, null, blocks.length, block))
                        selectBlock(block.id)
                        setCanvasMode("edit")
                      }}
                    >
                      <span className="portal-editor__library-item-main">
                        <strong>{t(`dashboard:portal.dataSources.${entry.source}`)}</strong>
                      </span>
                      <span className="portal-editor__library-item-hint">
                        {t(`dashboard:portal.dataSourceHints.${entry.source}`)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="portal-editor__rail-scroll">
              <PortalComponentsPanel
                components={components}
                tournamentComponents={tournamentComponents}
                selectedBlock={masterEdit ? null : selectedBlock}
                t={t}
                promptName={async (title, defaultValue) =>
                  feedback.prompt({
                    title,
                    defaultValue: defaultValue ?? "",
                    confirmLabel: t("dashboard:common.save"),
                    cancelLabel: t("dashboard:common.cancel"),
                  })
                }
                onComponentsChange={(next) => setPortal({ ...draft, components: next })}
                onEditMaster={editComponentMaster}
                onCopyTournamentComponent={
                  isTournamentScope
                    ? undefined
                    : (component) => {
                        const copied = {
                          ...component,
                          id: newId("component"),
                          master: cloneBlockDeep(component.master, newId),
                          variants: component.variants.map((variant) => ({
                            ...variant,
                            id: newId("variant"),
                            master: cloneBlockDeep(variant.master, newId),
                          })),
                        }
                        setPortal({
                          ...draft,
                          components: [...components, copied],
                        })
                        notify.success(t("dashboard:portal.copyComponentToEdition"))
                      }
                }
                onCreateFromSelection={(name) => {
                  if (!selectedBlock || selectedBlock.type === "instance" || masterEdit) return
                  const master = cloneBlockDeep(selectedBlock, newId)
                  setPortal({
                    ...draft,
                    components: [
                      ...components,
                      {
                        id: newId("component"),
                        name,
                        master,
                        variants: [],
                      },
                    ],
                  })
                }}
                onInsertInstance={(componentId, variantId) => {
                  if (masterEdit) stopEditingComponentMaster()
                  const block = emptyBlock("instance")
                  block.props = {
                    componentId,
                    ...(variantId ? { variantId } : {}),
                  }
                  const targetBlocks = page?.blocks ?? []
                  updatePage({
                    blocks: insertBlock(targetBlocks, null, targetBlocks.length, block),
                  })
                  selectBlock(block.id)
                  setCanvasMode("edit")
                }}
              />
            </div>
          )}
        </aside>

        <main className="portal-editor__column portal-editor__column--canvas">
          {page || masterEdit ? (
            <div className="portal-editor__preview-shell">
              {masterEdit && editingComponent ? (
                <Toolbar className="portal-editor__master-banner">
                  <Text muted>
                    {t("dashboard:portal.editingComponentMaster")} ({editingComponent.name})
                  </Text>
                  <Button size="sm" variant="secondary" onClick={stopEditingComponentMaster}>
                    {t("dashboard:portal.doneEditingComponent")}
                  </Button>
                </Toolbar>
              ) : null}
              <div
                className={cn(
                  "portal-editor__preview-frame",
                  previewDevice === "tablet" && "is-tablet",
                  previewDevice === "mobile" && "is-mobile",
                )}
              >
                <article
                  className="portal-page portal-editor__preview-theme theme-scope"
                  data-portal-page={page?.slug ?? editingComponent?.id ?? "master"}
                  style={themeStyle}
                >
                  <PortalDataProvider
                    editionId={String(edition_id ?? "")}
                    tournamentId={String(tournament_id)}
                    lng={lng}
                    enableLive={!isTournamentScope && Boolean(edition_id)}
                  >
                  {canvasMode === "page" && page && !masterEdit ? (
                    blocks.length ? (
                      <PortalPageRenderer
                        page={page}
                        hiddenBlockTypes={hiddenBlockTypes}
                        t={t}
                        breakpoint={previewDevice}
                        components={components}
                        renderModule={(ctx) =>
                          renderPortalModule(ctx, {
                            mode: "editor",
                            lng,
                            tournamentId: String(tournament_id),
                            editionId: String(edition_id ?? ""),
                          })
                        }
                      />
                    ) : (
                      <Text muted>{t("dashboard:portal.noBlocks")}</Text>
                    )
                  ) : (
                    <div className="portal-editor__blocks">
                      {renderEditableBlocks(blocks, null)}
                      {blocks.length === 0 ? (
                        <Toolbar className="portal-editor__empty-actions">
                          <Button
                            size="sm"
                            onClick={() =>
                              insertLibraryBlock("hero", { parentId: null, index: 0 })
                            }
                          >
                            {t("dashboard:portal.addHero")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              insertLibraryBlock("heading", { parentId: null, index: 0 })
                            }
                          >
                            {t("dashboard:portal.addHeading")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              insertLibraryBlock("text", { parentId: null, index: 0 })
                            }
                          >
                            {t("dashboard:portal.addText")}
                          </Button>
                        </Toolbar>
                      ) : null}
                    </div>
                  )}
                  </PortalDataProvider>
                </article>
              </div>
              {libraryDragging ? (
                <div className="portal-editor__library-overlay" aria-hidden>
                  {t("dashboard:portal.dragHint")}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="empty-state">{t("dashboard:portal.createPageHint")}</div>
          )}
        </main>

        <aside className="portal-editor__column portal-editor__column--inspector">
          <div className="portal-editor__inspector-tabs" role="tablist">
            <Button
              size="sm"
              variant={inspectorTab === "design" ? "default" : "ghost"}
              onClick={() => setInspectorTab("design")}
              role="tab"
              aria-selected={inspectorTab === "design"}
            >
              {t("dashboard:portal.tabDesign")}
            </Button>
            <Button
              size="sm"
              variant={inspectorTab === "style" ? "default" : "ghost"}
              onClick={() => setInspectorTab("style")}
              role="tab"
              aria-selected={inspectorTab === "style"}
            >
              {t("dashboard:portal.tabStyle")}
            </Button>
          </div>

          <div className="portal-editor__rail-scroll">
            {inspectorTab === "design" && selectedBlock && selectedPath ? (
              <PortalBlockInspector
                block={selectedBlock}
                blocks={blocks}
                onBlocksChange={updateBlocks}
                index={selectedPath.index}
                total={selectedSiblings.length}
                label={displayBlockLabel(selectedBlock)}
                t={t}
                mediaOwnerId={mediaOwnerId}
                mediaScope={mediaScope}
                mediaSource={mediaSource}
                onMediaLibraryChange={mergeMediaLibrary}
                divisionOptions={divisionOptions}
                divisionsEnabled={!isTournamentScope && moduleFlags.multiDivision}
                components={components}
                onDetachInstance={
                  !masterEdit && selectedBlock.type === "instance"
                    ? () => detachInstance(selectedBlock.id)
                    : undefined
                }
                onEditComponentMaster={
                  !masterEdit && selectedBlock.type === "instance"
                    ? editComponentMaster
                    : undefined
                }
                onError={(message) => notify.error(message)}
                onMove={(direction) => updateBlocks(siblingMove(blocks, selectedBlock.id, direction))}
                onDuplicate={() => {
                  const copy = cloneBlockDeep(selectedBlock, newId)
                  updateBlocks(
                    insertBlock(
                      blocks,
                      selectedPath.parentId,
                      selectedPath.index + 1,
                      copy,
                    ),
                  )
                  selectBlock(copy.id)
                }}
                onDelete={() => void confirmDeleteBlock(selectedBlock.id)}
              />
            ) : null}

            {inspectorTab === "design" && !selectedBlock ? (
              !masterEdit && page ? (
                <div className="portal-editor__page-meta portal-editor__page-meta--rail">
                  <Text className="portal-editor__column-title">
                    {t("dashboard:portal.pageSettings")}
                  </Text>
                  <FormField
                    label={t("dashboard:portal.pageTitle")}
                    description={t("dashboard:portal.pageTitleHint")}
                  >
                    <Input
                      value={page.title}
                      onChange={(e) => updatePage({ title: e.target.value })}
                    />
                  </FormField>
                  <FormField
                    label={t("dashboard:portal.slug")}
                    description={t("dashboard:portal.slugHint")}
                  >
                    <Input
                      value={page.slug}
                      disabled={page.kind === "system"}
                      onChange={(e) =>
                        updatePage({ slug: slugifyPageTitle(e.target.value) || page.slug })
                      }
                    />
                  </FormField>
                  <FormField
                    label={t("dashboard:portal.seoTitle")}
                    description={t("dashboard:portal.seoTitleHint")}
                  >
                    <Input
                      value={page.seoTitle ?? ""}
                      maxLength={70}
                      placeholder={page.title}
                      onChange={(e) => {
                        const next = e.target.value.slice(0, 70)
                        updatePage({ seoTitle: next || undefined })
                      }}
                    />
                  </FormField>
                  <FormField
                    label={t("dashboard:portal.seoDescription")}
                    description={t("dashboard:portal.seoDescriptionHint")}
                  >
                    <Textarea
                      value={page.seoDescription ?? ""}
                      maxLength={160}
                      rows={4}
                      onChange={(e) => {
                        const next = e.target.value.slice(0, 160)
                        updatePage({ seoDescription: next || undefined })
                      }}
                    />
                  </FormField>
                  <FormField
                    label={t("dashboard:portal.seoKeywords")}
                    description={t("dashboard:portal.seoKeywordsHint")}
                  >
                    <Input
                      value={formatSeoKeywords(page.seoKeywords)}
                      placeholder={t("dashboard:portal.seoKeywordsPlaceholder")}
                      onChange={(e) =>
                        updatePage({ seoKeywords: parseSeoKeywords(e.target.value) })
                      }
                    />
                  </FormField>
                  <label className="portal-editor__check-row portal-editor__publish-row">
                    <Checkbox
                      checked={page.published}
                      onCheckedChange={(checked) => updatePage({ published: checked === true })}
                    />
                    <span>
                      <strong>{t("dashboard:portal.published")}</strong>
                      <Text muted as="span">
                        {" "}
                        — {t("dashboard:portal.publishedHint")}
                      </Text>
                    </span>
                  </label>
                  <Text muted>{t("dashboard:portal.selectBlockHint")}</Text>
                </div>
              ) : (
                <Text muted>{t("dashboard:portal.selectBlock")}</Text>
              )
            ) : null}

            {inspectorTab === "style" ? (
              <PortalThemePanel
                theme={draft.theme}
                modules={moduleFlags}
                modulesEditable={false}
                onThemeChange={(theme) => setPortal({ ...draft, theme })}
                t={t}
              />
            ) : null}
          </div>
        </aside>
      </div>

      <Dialog open={addPageOpen} onOpenChange={setAddPageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:portal.addPageDialogTitle")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:portal.pageTitle")}
              description={t("dashboard:portal.pageTitleHint")}
            >
              <Input
                value={newPageTitle}
                autoFocus
                onChange={(e) => {
                  const next = e.target.value
                  setNewPageTitle(next)
                  if (!newPageSlugTouched) setNewPageSlug(slugifyPageTitle(next))
                }}
              />
            </FormField>
            <FormField
              label={t("dashboard:portal.slug")}
              description={t("dashboard:portal.slugHint")}
            >
              <Input
                value={newPageSlug}
                onChange={(e) => {
                  setNewPageSlugTouched(true)
                  setNewPageSlug(slugifyPageTitle(e.target.value))
                }}
              />
            </FormField>
            <Toolbar>
              <Button onClick={createPageFromDialog} disabled={!newPageTitle.trim() && !newPageSlug.trim()}>
                {t("dashboard:portal.addPage")}
              </Button>
              <Button variant="outline" onClick={() => setAddPageOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </div>
  )
}
