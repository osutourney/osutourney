import { asRecord, asRecordArray } from "@/lib/format-record"

export function teamSheetView(data: Record<string, unknown> | undefined) {
  if (!data) return null
  const content = asRecord(data.content) ?? {}
  return {
    ...data,
    comforts: asRecordArray(data.comforts ?? content.comforts),
    votes: asRecordArray(data.votes ?? content.votes),
    marks: asRecordArray(data.marks ?? content.marks),
    comments: asRecordArray(data.comments ?? content.comments),
    lineup: data.lineup ?? content.lineup,
    scores: asRecordArray(data.scores ?? content.scores),
    meta: asRecord(data.meta ?? content.meta) ?? {},
  }
}