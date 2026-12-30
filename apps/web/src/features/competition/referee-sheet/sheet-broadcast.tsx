import { announcementText, startingSoonText, streamTitle } from '@osutourney/rules/referee-helpers';
import { Text, Toolbar } from '@osutourney/ui';
import { CopyActionButton } from '@/components/copy-action-button';
import type { RefereeRulesFacts } from '@osutourney/rules/referee-rules-facts';

/** Copyable texts for the stream and for announcing the result. */
export function SheetBroadcast({
  t,
  streamInput,
  facts,
  results,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  streamInput: Parameters<typeof streamTitle>[0];
  facts: RefereeRulesFacts;
  results: string;
}) {
  return (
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
  );
}
