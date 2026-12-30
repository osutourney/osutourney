import {
  Input,
  PropField,
  PropGrid,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@osutourney/ui';
import type { HubDialog } from './local-hub-types';
import { LocalFormDialog } from './local-form-dialog';
import type { RefereeMessageKey } from "../../lib/i18n"

export function LocalTeamDialog({
  dialog,
  editingPlayerId,
  t,
  closeDialog,
  handleSaveMember,
  memberName,
  memberTeamId,
  setMemberName,
  memberOsuId,
  setMemberOsuId,
  setMemberTeamId,
  teamLabel,
  bundle,
  memberDiscordId,
  memberDiscordUsername,
  setMemberDiscordId,
  setMemberDiscordUsername,
}: {
  dialog: HubDialog;
  editingPlayerId: string | null;
  t: (key: RefereeMessageKey) => string;
  closeDialog: () => void;
  handleSaveMember: () => void;
  memberName: string;
  memberTeamId: string;
  setMemberName: React.Dispatch<React.SetStateAction<string>>;
  memberOsuId: string;
  setMemberOsuId: React.Dispatch<React.SetStateAction<string>>;
  setMemberTeamId: React.Dispatch<React.SetStateAction<string>>;
  teamLabel: (id: string) => string | undefined;
  bundle: { kind: "osutourney.referee.local"; version: 1; tournament: { id: string; name: string; createdAt: string; updatedAt: string; abbreviation?: string | undefined; }; edition: { id: string; name: string; createdAt: string; updatedAt: string; tournamentId: string; matchRules: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; }; }; teams: { id: string; name: string; captainId: string | null; logoUrl: string | null; seed: number | null; }[]; players: { id: string; teamId: string | null; username: string; osuId: string | null; osuUsername: string | null; discordId: string | null; discordUsername: string | null; isReserve?: boolean | undefined; }[]; mappools: { id: string; name: string; beatmaps: { id: string; slot: string; tiebreaker?: boolean | undefined; length?: number | undefined; version?: string | undefined; osuBeatmapId?: string | number | undefined; beatmapSetId?: string | number | undefined; mod?: string | undefined; title?: string | undefined; artist?: string | undefined; mapper?: string | undefined; sr?: number | undefined; bpm?: number | undefined; cs?: number | undefined; ar?: number | undefined; od?: number | undefined; hp?: number | undefined; maxCombo?: number | undefined; coverUrl?: string | undefined; songUrl?: string | undefined; unbannable?: boolean | undefined; unprotectable?: boolean | undefined; }[]; }[]; matches: { id: string; name: string; format: "team_match" | "qualifier" | "play_all"; status: "open" | "closed" | "forfeit"; createdAt: string; updatedAt: string; homeTeamId?: string | null | undefined; awayTeamId?: string | null | undefined; mappoolId?: string | null | undefined; rules?: { format: "team_match" | "qualifier" | "play_all"; draft: { bansPerTeam: number; protectsPerTeam: number; bestOf: number; firstTo: number; firstPick: "roll" | "red" | "blue"; protectOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; banOrder?: "abba" | "abab" | "winner_first" | "loser_first" | "fixed" | undefined; doublePick?: boolean | undefined; doubleBan?: boolean | undefined; maxSameModPickStreak?: number | undefined; maxSameModBanStreak?: number | undefined; tiebreaker?: boolean | undefined; playersPerSide?: number | undefined; }; teamSize?: number | undefined; } | undefined; result?: Record<string, unknown> | undefined; closedAt?: string | null | undefined; }[]; lobbies: { id: string; name: string; status: "open" | "closed" | "forfeit"; matchId: string; teamIds: string[]; settings: Record<string, unknown>; mappoolId?: string | null | undefined; draft?: unknown; closedAt?: string | null | undefined; externalId?: string | null | undefined; redTeamId?: string | null | undefined; blueTeamId?: string | null | undefined; refereeUserId?: string | number | null | undefined; }[]; };
  memberDiscordId: string;
  memberDiscordUsername: string;
  setMemberDiscordId: React.Dispatch<React.SetStateAction<string>>;
  setMemberDiscordUsername: React.Dispatch<React.SetStateAction<string>>;
}) {
  return (
    <LocalFormDialog
      open={dialog === "member"}
      title={editingPlayerId ? t("localEditMember") : t("localAddMember")}
      onClose={closeDialog}
      onSubmit={handleSaveMember}
      canSubmit={Boolean(memberName.trim() && memberTeamId)}
      cancelLabel={t("cancel")}
      submitLabel={t("localSave")}
    >
      <PropGrid columns={2}>
        <PropField label={t("localMemberName")} htmlFor="local-member-name">
          <Input id="local-member-name" autoFocus value={memberName} onChange={(e) => setMemberName(e.target.value)} />
        </PropField>
        <PropField label={t("localOsuId")} htmlFor="local-member-osu">
          <Input
            id="local-member-osu"
            inputMode="numeric"
            value={memberOsuId}
            onChange={(e) => setMemberOsuId(e.target.value)}
          />
        </PropField>
        <PropField label={t("localMemberTeam")} htmlFor="local-member-team" span="full">
          <Select value={memberTeamId || null} onValueChange={(v) => setMemberTeamId(v ?? "")}>
              <SelectTrigger id="local-member-team">
                <SelectValue placeholder={t("localMemberTeam")}>{teamLabel(memberTeamId)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {bundle.teams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
        </PropField>
      </PropGrid>
      <Section
        flat
        collapsible
        defaultOpen={Boolean(memberDiscordId || memberDiscordUsername)}
        title={t("localDiscordSection")}
      >
        <PropGrid columns={2}>
          <PropField label={t("localDiscordId")} htmlFor="local-member-discord-id">
            <Input
              id="local-member-discord-id"
              inputMode="numeric"
              value={memberDiscordId}
              onChange={(e) => setMemberDiscordId(e.target.value)}
            />
          </PropField>
          <PropField label={t("localDiscordUsername")} htmlFor="local-member-discord-name">
            <Input
              id="local-member-discord-name"
              value={memberDiscordUsername}
              onChange={(e) => setMemberDiscordUsername(e.target.value)}
            />
          </PropField>
        </PropGrid>
      </Section>
    </LocalFormDialog>
  );
}
