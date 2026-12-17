import { asRecordArray } from "./format-record"

export type WorkspaceRow = Record<string, unknown>

/** Workspaces created by the user that are not tied to an edition team. */
export function isStandaloneWorkspace(row: WorkspaceRow): boolean {
  return row.standalone === true || (row.edition_id == null && row.editionId == null)
}

/** Sheet to open for a workspace: default sheet, else the first one. */
export function workspaceSheetHref(lng: string, row: WorkspaceRow): string {
  const defaultId = row.default_sheet_id ?? row.defaultSheetId
  const firstId = asRecordArray(row.sheets)[0]?.id
  const sheetId = defaultId ?? firstId ?? row.id
  return `/${lng}/sheets/${sheetId}`
}

/** Sheet id from the `ensure-edition-team` response (`sheet.id` or the workspace default sheet). */
export function sheetIdFromEnsureResult(data: Record<string, unknown>): string | null {
  const sheet = data.sheet
  if (sheet && typeof sheet === "object" && !Array.isArray(sheet)) {
    const id = (sheet as Record<string, unknown>).id
    if (id != null) return String(id)
  }
  const workspace = data.workspace
  if (workspace && typeof workspace === "object" && !Array.isArray(workspace)) {
    const w = workspace as Record<string, unknown>
    const fallback = w.default_sheet_id ?? w.defaultSheetId ?? w.default_sheetId
    if (fallback != null) return String(fallback)
  }
  return null
}
