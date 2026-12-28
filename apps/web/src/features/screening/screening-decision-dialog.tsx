import type { ConfirmOptions } from '../../components/feedback/confirm-dialog';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from '@osutourney/ui';
import { EntityThumb, rowUserAvatar, rowUserDisplayName, rowUserRank } from '@/components/entity';
import { StatusChip } from '@/components/status-chip';
import { AppealThread } from '@/features/screening/appeal-thread';
import { reasonLabelKey } from '@/features/screening/eligibility-check';
import { formatDateTime } from '@/lib/format-date';
import { type Row, appealMessagesOf } from './screening-rows';
import type { EligibilityCheckResult } from './eligibility-check';
import type { UseMutationResult } from '@tanstack/react-query';

export function ScreeningDecisionDialog({
  selected,
  setSelectedPlayerId,
  setSelectedItem,
  t,
  notes,
  setNotes,
  reply,
  setReply,
  appealsOpen,
  review,
  confirmThen,
  decide,
  revert,
}: {
  selected: { player: Row; playerId: string; screening: Row | null; status: string; check: EligibilityCheckResult; } | null;
  setSelectedPlayerId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedItem: React.Dispatch<React.SetStateAction<{ player: Row; playerId: string; screening: Row | null; status: string; check: EligibilityCheckResult; } | null>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  notes: string;
  setNotes: React.Dispatch<React.SetStateAction<string>>;
  reply: string;
  setReply: React.Dispatch<React.SetStateAction<string>>;
  appealsOpen: boolean;
  review: UseMutationResult<unknown, Error, { decision?: "accepted" | "denied" | undefined; message?: string | undefined; }, unknown>;
  confirmThen: (options: ConfirmOptions, action: () => void) => Promise<void>;
  decide: UseMutationResult<unknown, Error, { playerId: string; existing: Row | null; status: "approved" | "rejected"; appealable?: boolean | undefined; result?: Record<string, unknown> | undefined; }, unknown>;
  revert: UseMutationResult<unknown, Error, string, unknown>;
}) {
  return (
    <Dialog
      open={selected != null}
      onOpenChange={(open) => {
        if (!open) {
          setSelectedPlayerId(null)
          setSelectedItem(null)
        }
      }}
    >
      <DialogContent size="lg">
        {selected ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {t("dashboard:screenings.playerTitle", {
                  name: rowUserDisplayName(selected.player),
                })}
              </DialogTitle>
              <DialogDescription>{t("dashboard:screenings.inspectDescription")}</DialogDescription>
            </DialogHeader>
            <Stack spacing="loose">
              <div className="screening-detail__hero">
                {(typeof selected.player.coverUrl === "string" && selected.player.coverUrl)
                || (typeof selected.player.banner === "string" && selected.player.banner) ? (
                  <img
                    src={String(selected.player.coverUrl ?? selected.player.banner)}
                    alt=""
                    className="screening-detail__cover"
                  />
                ) : (
                  <div className="screening-detail__cover screening-detail__cover--empty" />
                )}
                <Toolbar>
                  <EntityThumb
                    kind="avatar"
                    src={rowUserAvatar(selected.player)}
                    name={rowUserDisplayName(selected.player)}
                  />
                  <StatusChip kind="screening" status={selected.status} />
                  <Text muted>
                    {t("dashboard:rows.rank")}: {rowUserRank(selected.player) ?? "—"}
                    {typeof selected.player.bws === "number" ? ` · BWS #${selected.player.bws.toLocaleString("en-US")}` : null}
                    {typeof selected.player.tier === "string" ? ` · ${selected.player.tier}` : null}
                  </Text>
                </Toolbar>
              </div>

              <div>
                <Text style={{ fontWeight: 600 }}>{t("dashboard:screenings.verifyResult")}</Text>
                {selected.check.ok ? (
                  <Text muted>{t("dashboard:screenings.verifyPass")}</Text>
                ) : (
                  <Stack spacing="tight">
                    <Text muted>{t("dashboard:screenings.verifyFail")}</Text>
                    {selected.check.reasons.map((reason) => (
                      <Badge key={reason} variant="destructive">
                        {t(reasonLabelKey(reason))}
                      </Badge>
                    ))}
                  </Stack>
                )}
              </div>

              <Textarea
                rows={3}
                value={notes}
                placeholder={t("dashboard:screenings.notes")}
                onChange={(event) => setNotes(event.target.value)}
              />

              {selected.screening
              && String(selected.screening.appealStatus ?? selected.screening.appeal_status ?? "") ? (
                <Stack spacing="tight">
                  <Text style={{ fontWeight: 600 }}>{t("dashboard:screenings.appealReview")}</Text>
                  <AppealThread messages={appealMessagesOf(selected.screening)} />
                  <Textarea
                    rows={2}
                    value={reply}
                    placeholder={t("dashboard:screenings.replyPlaceholder")}
                    onChange={(event) => setReply(event.target.value)}
                  />
                  <Toolbar>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!appealsOpen || review.isPending}
                      onClick={() => review.mutate({ message: reply.trim() || undefined })}
                    >
                      {t("dashboard:screenings.sendReply")}
                    </Button>
                    <Button
                      size="sm"
                      disabled={!appealsOpen || review.isPending}
                      onClick={() =>
                        void confirmThen(
                          {
                            title: t("dashboard:screenings.acceptConfirmTitle"),
                            description: t("dashboard:screenings.acceptConfirmBody"),
                            confirmLabel: t("dashboard:screenings.acceptAppeal"),
                          },
                          () =>
                            review.mutate({
                              decision: "accepted",
                              message: reply.trim() || undefined,
                            }),
                        )
                      }
                    >
                      {t("dashboard:screenings.acceptAppeal")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!appealsOpen || review.isPending}
                      onClick={() =>
                        void confirmThen(
                          {
                            title: t("dashboard:screenings.denyConfirmTitle"),
                            description: t("dashboard:screenings.denyConfirmBody"),
                            confirmLabel: t("dashboard:screenings.denyAppeal"),
                            destructive: true,
                          },
                          () =>
                            review.mutate({
                              decision: "denied",
                              message: reply.trim() || undefined,
                            }),
                        )
                      }
                    >
                      {t("dashboard:screenings.denyAppeal")}
                    </Button>
                  </Toolbar>
                </Stack>
              ) : null}

              <Toolbar>
                <Button
                  disabled={decide.isPending}
                  loading={decide.isPending && decide.variables?.status === "approved"}
                  onClick={() =>
                    void confirmThen(
                      {
                        title: t("dashboard:screenings.approveConfirmTitle"),
                        description: selected.check.ok
                          ? t("dashboard:screenings.approveConfirmBody")
                          : t("dashboard:screenings.forceApproveConfirmBody"),
                        confirmLabel: selected.check.ok
                          ? t("dashboard:ops.approve")
                          : t("dashboard:screenings.forceApprove"),
                      },
                      () =>
                        decide.mutate({
                          playerId: selected.playerId,
                          existing: selected.screening,
                          status: "approved",
                          result: {
                            reasons: selected.check.reasons,
                            forced: !selected.check.ok,
                          },
                        }),
                    )
                  }
                >
                  {selected.check.ok
                    ? t("dashboard:ops.approve")
                    : t("dashboard:screenings.forceApprove")}
                </Button>
                <Button
                  variant="destructive"
                  disabled={decide.isPending}
                  onClick={() =>
                    void confirmThen(
                      {
                        title: t("dashboard:screenings.rejectConfirmTitle"),
                        description: t("dashboard:screenings.rejectConfirmBody"),
                        confirmLabel: t("dashboard:ops.reject"),
                        destructive: true,
                      },
                      () =>
                        decide.mutate({
                          playerId: selected.playerId,
                          existing: selected.screening,
                          status: "rejected",
                          appealable: true,
                          result: { reasons: selected.check.reasons },
                        }),
                    )
                  }
                >
                  {t("dashboard:screenings.rejectAppealable")}
                </Button>
                <Button
                  variant="destructive"
                  disabled={decide.isPending}
                  onClick={() =>
                    void confirmThen(
                      {
                        title: t("dashboard:screenings.rejectFinalConfirmTitle"),
                        description: t("dashboard:screenings.rejectFinalConfirmBody"),
                        confirmLabel: t("dashboard:screenings.rejectFinal"),
                        destructive: true,
                      },
                      () =>
                        decide.mutate({
                          playerId: selected.playerId,
                          existing: selected.screening,
                          status: "rejected",
                          appealable: false,
                          result: { reasons: selected.check.reasons, final: true },
                        }),
                    )
                  }
                >
                  {t("dashboard:screenings.rejectFinal")}
                </Button>
                {selected.screening
                && (selected.status === "approved" || selected.status === "rejected") ? (
                  <Button
                    variant="ghost"
                    loading={revert.isPending}
                    onClick={() =>
                      void confirmThen(
                        {
                          title: t("dashboard:screenings.revertConfirmTitle"),
                          description: t("dashboard:screenings.revertConfirmBody"),
                          confirmLabel: t("dashboard:screenings.revert"),
                          destructive: true,
                        },
                        () => revert.mutate(String(selected.screening?.id)),
                      )
                    }
                  >
                    {t("dashboard:screenings.revert")}
                  </Button>
                ) : null}
              </Toolbar>
              {selected.screening?.reviewedAt || selected.screening?.reviewed_at ? (
                <Text muted>
                  {t("dashboard:screenings.reviewedAt")}:{" "}
                  {formatDateTime(
                    String(selected.screening.reviewedAt ?? selected.screening.reviewed_at),
                  )}
                </Text>
              ) : null}
            </Stack>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
