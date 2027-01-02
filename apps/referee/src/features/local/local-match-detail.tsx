import { readNodeDraft } from '@osutourney/rules/node-draft';
import { DialogHeader, DialogTitle, sortBySlot, Stack, Text } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"
import type { LocalEditionBundle, LocalMatch } from "../../lib/local/schema"

type LocalMatchDetailProps = {
  t: (key: RefereeMessageKey) => string
  bundle: LocalEditionBundle
  match: LocalMatch
}

export function LocalMatchDetail({ t, bundle, match }: LocalMatchDetailProps) {
  const lobby = bundle.lobbies.find((l) => l.matchId === match.id)
  const draft = readNodeDraft({ draft: lobby?.draft ?? match.result?.draft })
  const pool = bundle.mappools.find((m) => m.id === (match.mappoolId ?? lobby?.mappoolId))
  const red = bundle.teams.find((team) => team.id === (match.homeTeamId ?? lobby?.redTeamId))
  const blue = bundle.teams.find((team) => team.id === (match.awayTeamId ?? lobby?.blueTeamId))

  return (
    <Stack spacing="loose" className="ref-local-detail">
      <DialogHeader>
        <DialogTitle>{t("localDetailTitle")}</DialogTitle>
      </DialogHeader>
      <div>
        <Text style={{ fontWeight: 700 }}>{match.name}</Text>
        <Text muted>
          {match.format} · {match.status}
          {match.closedAt ? ` · ${new Date(match.closedAt).toLocaleString()}` : ""}
        </Text>
      </div>
      <div>
        <Text style={{ fontWeight: 600 }}>{t("localTeamsTitle")}</Text>
        <Text muted>
          {red?.name ?? "—"} vs {blue?.name ?? "—"}
        </Text>
      </div>
      <div>
        <Text style={{ fontWeight: 600 }}>{t("localPickMappool")}</Text>
        <Text muted>{pool?.name ?? "—"}</Text>
        {pool ? (
          <ul className="ref-local-beatmaps">
            {sortBySlot(pool.beatmaps, (bm) => bm.slot).map((bm) => (
              <li key={bm.id}>
                <Text muted>
                  {bm.slot}
                  {bm.osuBeatmapId != null ? ` · ${bm.osuBeatmapId}` : ""}
                  {bm.title ? ` · ${bm.title}` : ""}
                </Text>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div>
        <Text style={{ fontWeight: 600 }}>{t("localDetailDraft")}</Text>
        {!draft ? (
          <Text muted>{t("localDetailNone")}</Text>
        ) : (
          <Stack spacing="tight">
            <Text muted>
              {t("localDetailScore")}: {draft.score.red} – {draft.score.blue} ({draft.status})
            </Text>
            {draft.protects.length ? (
              <Text muted>
                Protects:{" "}
                {draft.protects
                  .map((row) => `${row.side}:${row.slot ?? row.beatmap_id}`)
                  .join(", ")}
              </Text>
            ) : null}
            {draft.bans.length ? (
              <Text muted>
                Bans:{" "}
                {draft.bans.map((row) => `${row.side}:${row.slot ?? row.beatmap_id}`).join(", ")}
              </Text>
            ) : null}
            {draft.picks.length ? (
              <Text muted>
                Picks:{" "}
                {draft.picks.map((row) => `${row.side}:${row.slot ?? row.beatmap_id}`).join(", ")}
              </Text>
            ) : null}
          </Stack>
        )}
      </div>
    </Stack>
  )
}
