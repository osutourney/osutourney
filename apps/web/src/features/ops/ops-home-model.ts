

export type DirectoryPayload = {
  tournaments?: unknown
  editions?: unknown
  users?: unknown
  meta?: Record<string, { page: number; limit: number; total: number; pages: number }>
}
