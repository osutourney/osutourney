import { announcementText, startingSoonText, streamTitle } from '@osutourney/rules/referee-helpers';
import { Text, Toolbar } from '@osutourney/ui';
import { MatchNoticesPanel } from '@/features/competition/match-notices-panel';
import { CopyActionButton } from '@/components/copy-action-button';

/** Copyable texts for the stream and for announcing the result. */
export function SheetBroadcast({
  t,
  streamInput,
  matchId,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  streamInput: Parameters<typeof streamTitle>[0];
  /** Empty where a match has no bot notices. */
  matchId: string;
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
      </Toolbar>
      <MatchNoticesPanel matchId={matchId} />
    </div>
  );
}
