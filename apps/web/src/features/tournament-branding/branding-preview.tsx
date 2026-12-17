"use client"

import type { BrandAssets } from "@osutourney/contracts"
import {
  Button,
  Input,
  Panel,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
} from "@osutourney/ui"
import { useMemo, type CSSProperties } from "react"
import { useThemeFonts } from "@/hooks/use-theme-fonts"
import { siteThemeStyle } from "@/lib/site-theme"
import { fontFileOf, patchFromDraft, type BrandingDraft } from "./branding-draft"

type T = (key: string, vars?: Record<string, string | number>) => string

/**
 * Renders the unsaved draft with the same token mapping the public portal uses.
 * `theme-scope` re-derives the radius / spacing / surface tokens on this element so
 * shape and density changes are visible exactly like they are on the site.
 */
export function BrandingPreview({
  draft,
  tournament,
  assets,
  background,
  t,
}: {
  draft: BrandingDraft
  tournament: Record<string, unknown> | undefined
  assets: BrandAssets
  background: string | null
  t: T
}) {
  const sources = useMemo(() => {
    const patch = patchFromDraft(draft, tournament)
    const bodyFile = fontFileOf(tournament, "body")
    const headingFile = fontFileOf(tournament, "heading")
    return {
      tournament: {
        settings: {
          colors: patch.colors,
          ...(background ? { background } : {}),
          theme: {
            fonts: {
              ...patch.fonts,
              ...(bodyFile ? { bodyFontFile: bodyFile } : {}),
              ...(headingFile ? { headingFontFile: headingFile } : {}),
            },
            sizes: patch.sizes,
            backgroundEffects: patch.backgroundEffects,
          },
        },
      },
    }
  }, [draft, tournament, background])
  const style = useMemo(() => siteThemeStyle(sources) as CSSProperties, [sources])
  useThemeFonts(sources)

  return (
    <div className="tournament-branding-preview theme-scope" style={style}>
      <div className="tournament-branding-preview__browser" aria-hidden>
        <div className="tournament-branding-preview__tab">
          {assets.favicon ? (
            <img
              src={assets.favicon}
              alt=""
              className="tournament-branding-preview__favicon"
              width={16}
              height={16}
            />
          ) : (
            <span className="tournament-branding-preview__favicon-fallback" />
          )}
          <span className="tournament-branding-preview__tab-label">
            {t("dashboard:tournament.branding.previewTabLabel")}
          </span>
        </div>
      </div>
      <div
        className="tournament-branding-preview__cover"
        style={assets.cover ? { backgroundImage: `url(${assets.cover})` } : undefined}
      >
        {assets.icon ? <img src={assets.icon} alt="" className="tournament-branding-preview__icon" /> : null}
      </div>
      <div className="tournament-branding-preview__body">
        <h3 className="tournament-branding-preview__title">{t("dashboard:tournament.branding.previewTitle")}</h3>
        <Text>{t("dashboard:tournament.branding.previewBody")}</Text>
        <Text muted>{t("dashboard:tournament.branding.previewMuted")}</Text>

        <div className="tournament-branding-preview__row">
          <Button size="sm">{t("dashboard:tournament.branding.previewPrimary")}</Button>
          <Button size="sm" variant="secondary">{t("dashboard:tournament.branding.previewSecondary")}</Button>
          <Button size="sm" variant="outline">{t("dashboard:tournament.branding.previewOutline")}</Button>
          <a href="#preview" className="tournament-branding-preview__link" onClick={(e) => e.preventDefault()}>
            {t("dashboard:tournament.branding.previewLink")}
          </a>
        </div>

        <Input
          readOnly
          tabIndex={-1}
          aria-label={t("dashboard:tournament.branding.previewInput")}
          placeholder={t("dashboard:tournament.branding.previewInput")}
        />

        <Tabs defaultValue="one">
          <TabsList>
            <TabsTrigger value="one" tabIndex={-1}>{t("dashboard:tournament.branding.previewTabOne")}</TabsTrigger>
            <TabsTrigger value="two" tabIndex={-1}>{t("dashboard:tournament.branding.previewTabTwo")}</TabsTrigger>
          </TabsList>
        </Tabs>

        <Panel variant="glass" className="tournament-branding-preview__card">
          <Text className="tournament-branding-preview__card-title">
            {t("dashboard:tournament.branding.previewCardTitle")}
          </Text>
          <Text muted>{t("dashboard:tournament.branding.previewCardBody")}</Text>
        </Panel>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("dashboard:tournament.branding.previewColTeam")}</TableHead>
              <TableHead>{t("dashboard:tournament.branding.previewColScore")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>{t("dashboard:tournament.branding.previewRowOne")}</TableCell>
              <TableCell>12</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t("dashboard:tournament.branding.previewRowTwo")}</TableCell>
              <TableCell>9</TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <div className="tournament-branding-preview__row">
          <span className="tournament-branding-preview__chip tournament-branding-preview__chip--success">
            {t("dashboard:tournament.branding.previewSuccess")}
          </span>
          <span className="tournament-branding-preview__chip tournament-branding-preview__chip--warning">
            {t("dashboard:tournament.branding.previewWarning")}
          </span>
          <span className="tournament-branding-preview__chip tournament-branding-preview__chip--danger">
            {t("dashboard:tournament.branding.previewDanger")}
          </span>
        </div>
      </div>
    </div>
  )
}
