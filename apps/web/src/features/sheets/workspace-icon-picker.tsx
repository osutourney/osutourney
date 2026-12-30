"use client"

import { IconTrash } from "@tabler/icons-react"
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Stack,
  Text,
  Toolbar,
  IconButton,
} from "@osutourney/ui"
import { useMemo, useRef, useState } from "react"
import { EntityThumb } from "@/components/entity-thumb"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { COUNTRY_CODES, countryName, flagImageUrl } from "@/lib/countries"
import "./workspace-icon-picker.css"

type WorkspaceIconPickerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentUrl?: string | null
  uploading: boolean
  onSelect: (url: string) => void
  onUpload: (file: File) => void
  onClear?: () => void
}

/** Short action dialog: pick a flag URL or upload a custom image. */
export function WorkspaceIconPicker({
  open,
  onOpenChange,
  currentUrl,
  uploading,
  onSelect,
  onUpload,
  onClear,
}: WorkspaceIconPickerProps) {
  const { t } = useSiteI18n()
  const [query, setQuery] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)

  const flags = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return COUNTRY_CODES
      .filter((code) => !needle || code.toLowerCase().includes(needle) || countryName(code).toLowerCase().includes(needle))
      .slice(0, 48)
  }, [query])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("dashboard:sheets.changeWorkspaceIcon")}</DialogTitle>
        </DialogHeader>
        <Stack spacing="loose">
          <Text muted>{t("dashboard:sheets.workspaceIconHint")}</Text>

          {currentUrl ? (
            <div className="workspace-icon-picker__current">
              <EntityThumb kind="icon" name={t("dashboard:sheets.currentIcon")} src={currentUrl} />
              <Text muted>{t("dashboard:sheets.currentIcon")}</Text>
              {onClear ? (
                <IconButton variant="ghost" disabled={uploading} onClick={onClear} aria-label={t("dashboard:common.remove")}><IconTrash aria-hidden /></IconButton>
              ) : null}
            </div>
          ) : null}

          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("dashboard:sheets.flagSearch")}
          />
          <div className="workspace-icon-picker__flags">
            {flags.map((code) => (
              <button
                key={code}
                type="button"
                className="workspace-icon-picker__flag"
                title={countryName(code)}
                onClick={() => onSelect(flagImageUrl(code))}
              >
                <img src={flagImageUrl(code, 80)} alt={countryName(code)} />
              </button>
            ))}
          </div>

          <Toolbar>
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) onUpload(file)
                event.target.value = ""
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? t("dashboard:common.uploading") : t("dashboard:sheets.uploadCustomIcon")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
