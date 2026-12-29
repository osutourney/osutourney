import { APPEAL_MAX_FILES, checkAppealFile } from '@osutourney/contracts/screening-appeal';

export type AppealFileIssue =
  | { reason: "empty" | "too_large" | "unsupported_type"; name: string }
  | { reason: "too_many" }

type FileLike = { name: string; size: number }

/** Adds picked files to the current selection, keeping valid ones and reporting the rest. */
export function mergeAppealFiles<T extends FileLike>(
  current: T[],
  incoming: T[],
): { files: T[]; issues: AppealFileIssue[] } {
  const files = [...current]
  const issues: AppealFileIssue[] = []
  for (const file of incoming) {
    const check = checkAppealFile(file)
    if (check !== "ok") {
      issues.push({ reason: check, name: file.name })
      continue
    }
    if (files.length >= APPEAL_MAX_FILES) {
      issues.push({ reason: "too_many" })
      break
    }
    files.push(file)
  }
  return { files, issues }
}
