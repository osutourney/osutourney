export function skipDraftForFormat(format: string | undefined): boolean {
  return format === "qualifier" || format === "play_all"
}