"use client"

import { useCallback, useEffect, useState } from "react"
import { Button, Input, LoadingState, Stack, Switch, Text, NumberStepper } from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { StatusChip } from "@/components/status-chip"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  getEdition,
  getEditionIrcConfig,
  patchEditionIrcConfig,
  testEditionIrc,
} from "@/lib/dashboard-api"
import {
  SettingsActions,
  SettingsCard,
  SettingsGrid,
  SettingsSwitchRow,
} from "@/features/settings/settings-card"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

const DEFAULT_HOST = "irc.ppy.sh"
const DEFAULT_PORT = "6667"

/** Edition-scoped Bancho IRC account. The password is write-only from the API. */
export function EditionIrcEditor({ editionId }: { editionId: string }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const queryKey = ["edition-irc", editionId]
  const { data, isLoading } = useQuery({ queryKey, queryFn: () => getEditionIrcConfig(editionId) })
  const edition = useQuery({
    queryKey: ["dash-edition", editionId],
    queryFn: () => getEdition(editionId),
  })
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [host, setHost] = useState(DEFAULT_HOST)
  const [port, setPort] = useState(DEFAULT_PORT)
  const [playersCanEnable, setPlayersCanEnable] = useState(false)

  const current = data ?? undefined
  const editionSettings = edition.data?.settings
  const storedPlayersCan =
    current?.playersCanEnableAutoreferee === true ||
    readStoredEditionSettings(editionSettings).playersCanEnableAutoreferee === true

  const reset = useCallback(() => {
    setUsername(current?.username ?? "")
    setPassword("")
    setHost(current?.host ?? DEFAULT_HOST)
    setPort(String(current?.port ?? DEFAULT_PORT))
    setPlayersCanEnable(storedPlayersCan)
  }, [current, storedPlayersCan])

  useEffect(reset, [reset])

  const save = useMutation({
    mutationFn: () => {
      const portNumber = Number(port)
      return patchEditionIrcConfig(editionId, {
        username: username.trim(),
        ...(password ? { password } : {}),
        host: host.trim() || DEFAULT_HOST,
        port: Number.isInteger(portNumber) && portNumber > 0 ? portNumber : Number(DEFAULT_PORT),
        playersCanEnableAutoreferee: playersCanEnable,
      })
    },
    onSuccess: () => {
      setPassword("")
      notify.success(t("dashboard:irc.saved"))
      void qc.invalidateQueries({ queryKey })
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
    },
    onError: (error) => notify.error(error),
  })

  const test = useMutation({
    mutationFn: () => testEditionIrc(editionId),
    onSuccess: () => {
      notify.info(t("dashboard:irc.testQueued"))
      window.setTimeout(() => void qc.invalidateQueries({ queryKey }), 1500)
    },
    onError: (error) => notify.error(error),
  })

  if (isLoading || edition.isLoading) return <LoadingState />

  const canSave = username.trim().length > 0 && (current?.hasPassword === true || password.length > 0)

  return (
    <Stack spacing="loose">
      <SettingsCard
        title={t("dashboard:irc.title")}
        description={t("dashboard:irc.description")}
        badge={
          <StatusChip
            status={current?.testStatus ?? "unverified"}
            label={t(`dashboard:irc.status.${current?.testStatus ?? "unverified"}`)}
          />
        }
      >
        <SettingsGrid columns={2}>
          <FormField
            label={t("dashboard:irc.username")}
            description={t("dashboard:irc.usernameHint")}
          >
            <Input value={username} onChange={(event) => setUsername(event.target.value)} />
          </FormField>
          <FormField
            label={t("dashboard:irc.password")}
            description={t("dashboard:irc.passwordHint")}
          >
            <Input
              type="password"
              value={password}
              placeholder={current?.hasPassword ? t("dashboard:irc.passwordKeep") : ""}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
            />
          </FormField>
          <FormField label={t("dashboard:irc.host")} description={t("dashboard:irc.hostHint")}>
            <Input value={host} placeholder={DEFAULT_HOST} onChange={(event) => setHost(event.target.value)} />
          </FormField>
          <FormField label={t("dashboard:irc.port")} description={t("dashboard:irc.portHint")}>
            <NumberStepper arrows={false}
              min={1}
              max={65535}
              value={port}
              placeholder={DEFAULT_PORT}
              onChange={(next) => setPort(next)}
            />
          </FormField>
        </SettingsGrid>
        <SettingsSwitchRow
          title={t("dashboard:irc.playersCanEnable")}
          description={t("dashboard:irc.playersCanEnableHint")}
          control={
            <Switch
              checked={playersCanEnable}
              onCheckedChange={setPlayersCanEnable}
              aria-label={t("dashboard:irc.playersCanEnable")}
            />
          }
        />
        {current?.lastError ? <Text muted>{current.lastError}</Text> : null}
        <SettingsActions
          saving={save.isPending}
          disabled={!canSave}
          onSave={() => save.mutate()}
          onClear={reset}
        >
          <Button
            variant="secondary"
            onClick={() => test.mutate()}
            disabled={!current?.hasPassword}
            loading={test.isPending}
          >
            {test.isPending ? t("dashboard:irc.testing") : t("dashboard:irc.test")}
          </Button>
        </SettingsActions>
      </SettingsCard>
    </Stack>
  )
}
