import { announcementText, startingSoonText, streamTitle } from '@osutourney/contracts/referee-helpers';
import { Text, Toolbar } from '@osutourney/ui';
import { CopyActionButton } from '@/components/copy-action-button';
import { RefereeLobbyControlsCopy } from '@/components/referee-lobby-controls-copy';
import { RefereeRulesStrip } from '@/components/referee-rules-strip';
import type { RefereeRulesFacts } from '@osutourney/contracts/referee-rules-facts';

export function SheetScoreboard({
  t,
  streamInput,
  facts,
  results,
  slotColors,
  name,
  timerSec,
  setCmd,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  streamInput: { tournament: string; stage: string | undefined; home: string; away: string; homeSeed: number | null; awaySeed: number | null; eventLabel: string | undefined; streamUrl: string | undefined; when: string | undefined; templates: { streamTitle?: string | undefined; announcement?: string | undefined; startingSoon?: string | undefined; }; };
  facts: RefereeRulesFacts;
  results: string;
  slotColors: Record<string, string>;
  name: string;
  timerSec: number;
  setCmd: string;
}) {
  return (
    <div className="referee-workspace__span">
      <div className="referee-sheet__broadcast">
        <div className="referee-sheet__broadcast-text">
          <Text style={{ fontWeight: 600 }}>{t("dashboard:referee.broadcastTitle")}</Text>
          <Text muted>{t("dashboard:referee.broadcastHint")}</Text>
        </div>
        <Toolbar className="referee-sheet__broadcast-actions">
          <CopyActionButton
            text={streamTitle(streamInput)}
            label={t("dashboard:referee.streamTitle")}
            title={t("dashboard:referee.streamTitle")}
          />
          <CopyActionButton
            text={announcementText(streamInput)}
            label={t("dashboard:referee.announcement")}
            title={t("dashboard:referee.announcement")}
          />
          <CopyActionButton
            text={startingSoonText(streamInput)}
            label={t("dashboard:referee.startingSoon")}
            title={t("dashboard:referee.startingSoon")}
          />
          {facts.format !== "qualifier" ? (
            <CopyActionButton
              text={results}
              label={t("dashboard:referee.resultsTitle")}
              title={t("dashboard:referee.resultsTitle")}
            />
          ) : null}
        </Toolbar>
      </div>

      <RefereeRulesStrip facts={facts} slotColors={slotColors} />

      <RefereeLobbyControlsCopy
        lobbyName={name}
        preferredTimerSec={timerSec}
        setRulesCommand={setCmd}
      />
    </div>
  );
}
