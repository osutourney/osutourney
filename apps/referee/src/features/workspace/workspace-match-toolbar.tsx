import { mpLinkFor } from '@osutourney/rules/referee-helpers';
import { Badge, Button, Panel, Text, Toolbar } from '@osutourney/ui';
import { IconPlus } from '@tabler/icons-react';
import type { NodeDraft } from '@osutourney/rules/node-draft';
import type { RefereeMessageKey } from "../../lib/i18n"

export function WorkspaceMatchToolbar({
  matchIndexNum,
  t,
  redTeamName,
  draft,
  blueTeamName,
  mpId,
  creatingLobby,
  handleCreateLobby,
}: {
  matchIndexNum: number | undefined;
  t: (key: RefereeMessageKey) => string;
  redTeamName: string;
  draft: NodeDraft | null;
  blueTeamName: string;
  mpId: string | null;
  creatingLobby: boolean;
  handleCreateLobby: () => Promise<void>;
}) {
  return (
    <Panel>
      <Panel.Body>
        <Toolbar className="ref-match-layout__actions">
          {matchIndexNum != null ? (
            <Badge variant="secondary" className="ref-match-card__index">
              {t("matchIndexBadge").replace("{n}", String(matchIndexNum))}
            </Badge>
          ) : null}
          <Text style={{ fontWeight: 700, fontSize: "1rem" }}>
            {redTeamName} ({draft?.score.red ?? 0}) vs ({draft?.score.blue ?? 0}){" "}
            {blueTeamName}
          </Text>
          {mpId ? (
            <Badge>{mpLinkFor(mpId)}</Badge>
          ) : (
            <Button
              size="sm"
              loading={creatingLobby}
              title="!mp make"
              onClick={() => void handleCreateLobby()}
            >
              <IconPlus size={15} />
              <span>{creatingLobby ? t("creatingLobby") : t("createLobbyBtn")}</span>
            </Button>
          )}
        </Toolbar>
      </Panel.Body>
    </Panel>
  );
}
