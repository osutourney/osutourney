

export const KIND_LABELS: Record<string, string> = {
  qualifier_join: "kindQualifierJoin",
  qualifier_propose_lobby: "kindProposeLobby",
  qualifier_switch_lobby: "kindSwitchLobby",
  bracket_propose_time: "kindBracketTime",
}

export const proposedTime = (row: Record<string, unknown>) => {
  const payload = row.payload && typeof row.payload === "object" ? (row.payload as Record<string, unknown>) : {}
  return payload.schedule_at ?? payload.proposedScheduleAt
}
