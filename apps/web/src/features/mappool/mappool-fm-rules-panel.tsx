"use client"

import { resolveFmRules } from '@osutourney/contracts/fm-rules-inheritance';
import { Button, Panel, Stack, Text, Toolbar } from "@osutourney/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { patchMappoolFmRules } from "@/features/mappool/api"
import {
  FmRulesInheritEditor,
  fmRulesDraftFrom,
  fmRulesFromDraft,
} from "@/features/fm-rules/fm-rules-inherit"

/** Mappool level of the Free Mod rules inheritance (edition > mappool > beatmap). */
export function MappoolFmRulesPanel({
  mappoolId,
  mappoolRules,
  editionSettings,
}: {
  mappoolId: string
  mappoolRules: unknown
  editionSettings: unknown
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [draft, setDraft] = useState(() => fmRulesDraftFrom(mappoolRules))

  useEffect(() => {
    setDraft(fmRulesDraftFrom(mappoolRules))
  }, [mappoolRules])

  const save = useMutation({
    mutationFn: async () => {
      const result = fmRulesFromDraft(draft)
      if (!result.ok) throw new Error(t("dashboard:mappools.fmInvalid"))
      return patchMappoolFmRules(mappoolId, { fmRules: result.fmRules })
    },
    onSuccess: () => {
      notify.success(t("dashboard:mappools.fmSaved"))
      void qc.invalidateQueries({ queryKey: ["mappool", mappoolId] })
    },
    onError: (e) => notify.error(e),
  })

  return (
    <Panel>
      <Panel.Header>
        <Text style={{ fontWeight: 600 }}>{t("dashboard:mappools.fmMappoolTitle")}</Text>
      </Panel.Header>
      <Panel.Body>
        <Stack spacing="loose">
          <FmRulesInheritEditor
            draft={draft}
            onChange={setDraft}
            inherited={resolveFmRules({ editionSettings })}
          />
          <Toolbar>
            <Button loading={save.isPending} onClick={() => save.mutate()}>
              {t("dashboard:common.save")}
            </Button>
          </Toolbar>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}
