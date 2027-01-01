"use client"

import { Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { readMappoolLinks } from "@osutourney/contracts/features"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { cleanLinks, LinkListField } from "@/components/link-list-field"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { setMappoolLinks } from "@/features/mappool/api"

/** Showcase videos and stream links of a pool, shown on its public page once published. */
export function MappoolLinksPanel({ mappoolId, links }: { mappoolId: string; links: unknown }) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const saved = readMappoolLinks(links)
  const [showcaseUrls, setShowcaseUrls] = useState(saved.showcaseUrls)
  const [streamUrls, setStreamUrls] = useState(saved.streamUrls)
  const save = useMutation({
    mutationFn: () =>
      setMappoolLinks(mappoolId, { showcaseUrls: cleanLinks(showcaseUrls), streamUrls: cleanLinks(streamUrls) }),
    onSuccess: () => {
      notify.success(t("dashboard:mappools.links.saved"))
      void qc.invalidateQueries()
    },
    onError: (e) => notify.error(e),
  })
  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:mappools.links.title")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <LinkListField
            label={t("dashboard:mappools.links.showcase")}
            description={t("dashboard:mappools.links.showcaseHint")}
            placeholder="https://youtube.com/…"
            value={showcaseUrls}
            onChange={setShowcaseUrls}
          />
          <LinkListField
            label={t("dashboard:mappools.links.stream")}
            description={t("dashboard:matches.meta.streamUrlHint")}
            placeholder="https://twitch.tv/…"
            currentLabel={t("dashboard:matches.meta.currentStream")}
            value={streamUrls}
            onChange={setStreamUrls}
          />
          <Toolbar>
            <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
              {t("dashboard:mappools.links.save")}
            </Button>
          </Toolbar>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
