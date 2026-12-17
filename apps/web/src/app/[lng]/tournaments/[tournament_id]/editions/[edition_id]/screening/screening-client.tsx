"use client"

import {
  APPEAL_FILE_ACCEPT,
  APPEAL_MAX_FILES,
  APPEAL_MAX_FILE_BYTES,
  APPEAL_MESSAGE_MAX_LENGTH,
} from "@osutourney/contracts"
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
  Textarea,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { StatusChip } from "@/components/status-chip"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { mergeAppealFiles, type AppealFileIssue } from "@/features/screening/appeal-files"
import { AppealThread } from "@/features/screening/appeal-thread"
import { getMyScreening, submitMyAppeal } from "@/features/site/api"

const MAX_MB = APPEAL_MAX_FILE_BYTES / (1024 * 1024)

export function EditionScreeningClient({
  lng,
  tournamentId,
  editionId,
  editionName,
}: {
  lng: string
  tournamentId: string
  editionId: string
  editionName: string
}) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const qc = useQueryClient()
  const { user, loading: authLoading, login } = useAuth()
  const pageUrl = `/${lng}/tournaments/${tournamentId}/editions/${editionId}/screening`
  const [message, setMessage] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const picker = useRef<HTMLInputElement | null>(null)
  const queryKey = ["my-screening", editionId]

  const mine = useQuery({
    queryKey,
    queryFn: () => getMyScreening(editionId),
    enabled: Boolean(user),
  })

  const send = useMutation({
    mutationFn: () => submitMyAppeal(editionId, message.trim(), files),
    onSuccess: (data) => {
      notify.success(t("screening.sent"))
      setMessage("")
      setFiles([])
      qc.setQueryData(queryKey, data)
    },
    onError: (e) => notify.error(e),
  })

  function issueText(issue: AppealFileIssue): string {
    if (issue.reason === "too_many") return t("screening.tooManyFiles", { max: APPEAL_MAX_FILES })
    return t(`screening.file.${issue.reason}`, { name: issue.name, size: MAX_MB })
  }

  function addFiles(picked: File[]) {
    const merged = mergeAppealFiles(files, picked)
    setFiles(merged.files)
    for (const issue of merged.issues) notify.error(issueText(issue))
  }

  if (authLoading) return <LoadingState>{t("common.loading")}</LoadingState>

  const header = (
    <PageHeader
      title={t("edition.myScreening")}
      description={editionName ? `${t("edition.myScreeningDescription")} · ${editionName}` : t("edition.myScreeningDescription")}
    />
  )

  if (!user) {
    return (
      <Stack spacing="loose">
        {header}
        <EmptyState title={t("screening.signIn")} description={t("screening.signInHint")}>
          <Button onClick={() => login(`${window.location.origin}${pageUrl}`)}>{t("auth.login")}</Button>
        </EmptyState>
      </Stack>
    )
  }

  const screening = mine.data?.screening ?? null

  return (
    <Stack spacing="loose">
      {header}

      {mine.isLoading ? <LoadingState>{t("common.loading")}</LoadingState> : null}
      {mine.isError ? (
        <EmptyState title={t("screening.loadFailed")}>
          <Button variant="outline" onClick={() => mine.refetch()}>
            {t("dashboard:list.retry")}
          </Button>
        </EmptyState>
      ) : null}
      {mine.isSuccess && !screening ? (
        <EmptyState title={t("screening.none")} description={t("screening.noneHint")} />
      ) : null}

      {screening ? (
        <>
          <Panel variant="glass">
            <Stack spacing="tight">
              <Text>
                <strong>{t("screening.result")}</strong>{" "}
                <StatusChip kind="screening" status={screening.status} />
              </Text>
              {screening.appealStatus ? (
                <Text>
                  <strong>{t("screening.appealStatus")}</strong>{" "}
                  <StatusChip
                    kind="screening"
                    status={screening.appealStatus}
                    label={t(`screening.appealStatuses.${screening.appealStatus}`)}
                  />
                </Text>
              ) : null}
            </Stack>
          </Panel>

          <Panel variant="glass">
            <Stack spacing="tight">
              <Text>
                <strong>{t("screening.thread")}</strong>
              </Text>
              <AppealThread messages={screening.messages} />
            </Stack>
          </Panel>

          {screening.canAppeal ? (
            <Panel variant="glass">
              <Stack spacing="tight">
                <Text>
                  <strong>{t("screening.appealTitle")}</strong>
                </Text>
                <Text muted>{t("screening.appealHint", { max: APPEAL_MAX_FILES, size: MAX_MB })}</Text>
                <FormField label={t("screening.messageLabel")}>
                  <Textarea
                    rows={6}
                    value={message}
                    maxLength={APPEAL_MESSAGE_MAX_LENGTH}
                    placeholder={t("screening.messagePlaceholder")}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </FormField>
                <input
                  ref={picker}
                  type="file"
                  multiple
                  hidden
                  accept={APPEAL_FILE_ACCEPT}
                  onChange={(e) => {
                    addFiles(Array.from(e.target.files ?? []))
                    e.target.value = ""
                  }}
                />
                {files.length > 0 ? (
                  <ul className="appeal-thread__files" aria-label={t("screening.attachments")}>
                    {files.map((file, index) => (
                      <li key={`${file.name}-${index}`} className="appeal-thread__file">
                        <span>{file.name}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                        >
                          {t("screening.removeFile")}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Toolbar>
                  <Button
                    variant="outline"
                    disabled={files.length >= APPEAL_MAX_FILES}
                    loading={send.isPending}
                    onClick={() => picker.current?.click()}
                  >
                    {t("screening.attach")}
                  </Button>
                  <Button disabled={!message.trim()} loading={send.isPending} onClick={() => send.mutate()}>
                    {t("screening.send")}
                  </Button>
                </Toolbar>
              </Stack>
            </Panel>
          ) : (
            <Text muted>
              {screening.appealStatus === "accepted"
                ? t("screening.accepted")
                : screening.appealable && !screening.appealsOpen && screening.appealStatus !== "denied"
                  ? t("screening.appealsClosed")
                  : screening.appealStatus
                    ? t("screening.closed")
                    : t("screening.notAppealable")}
            </Text>
          )}
        </>
      ) : null}
    </Stack>
  )
}
