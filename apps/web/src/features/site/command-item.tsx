"use client"

import {
  Badge,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  IconButton,
} from "@osutourney/ui"
import { IconCheck, IconChevronDown, IconCopy, IconTerminal2 } from "@tabler/icons-react"
import { useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { type CommandRow, commandUsage, capitalize, writeClipboard, roleBadgeVariant } from "@/features/site/commands-model"

export function CommandItem({ row }: { row: CommandRow }) {
  const { t } = useSiteI18n()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const { group, command, usage } = row

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <section className="site-bot-commands-commands__group-section-section-box">
        <div className="site-bot-commands-commands__command-row">
          <CollapsibleTrigger
            className={cn(
              "site-bot-commands-commands__group-section-collapsible-trigger-row",
              "site-bot-commands-commands__group-section-collapsible-trigger",
            )}
          >
            <span className="site-bot-commands-commands__command-card-stack">
              <span className="site-bot-commands-commands__group-heading">
                <IconTerminal2 className="site-bot-commands-commands__group-section-icon-terminal2-icon" />
                <span className="site-bot-commands-commands__group-section-text">
                  {commandUsage(group.name, command.name)}
                </span>
                <Badge variant="secondary">{capitalize(group.name)}</Badge>
              </span>
              <span className="site-bot-commands-commands__group-section-muted">
                {command.description}
              </span>
            </span>
            <IconChevronDown
              className={cn(
                "site-bot-commands-commands__group-section-icon-chevron-down-muted",
                open && "site-bot-commands-commands__group-section-icon-chevron-down",
              )}
            />
          </CollapsibleTrigger>
          <IconButton
            variant="ghost"
            aria-label={copied ? t("commands.copied") : t("commands.copy")}
            onClick={() => {
              writeClipboard(usage)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? <IconCheck aria-hidden /> : <IconCopy aria-hidden />}
          </IconButton>
        </div>
        <CollapsibleContent>
          <div className="site-bot-commands-commands__command-card-article-box">
            <div className="site-bot-commands-commands__command-card-row">
              <div className="site-bot-commands-commands__command-card-stack">
                <p className="site-bot-commands-commands__command-card-p-muted">
                  {t("commands.usage")}
                </p>
                <code className="site-bot-commands-commands__command-card-code">{usage}</code>
              </div>
              <div className="site-bot-commands-commands__command-card-row-2">
                <Badge variant={roleBadgeVariant(command.min_role)}>
                  {t(`commands.roles.${command.min_role}`)}
                </Badge>
                {command.requires_active_edition ? (
                  <Badge variant="outline">{t("commands.activeEditionRequired")}</Badge>
                ) : null}
              </div>
            </div>
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  )
}
