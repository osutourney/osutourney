"use client"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@osutourney/ui"
import { IconPlus } from "@tabler/icons-react"
import { Fragment } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SHEET_SNIPPETS, type SheetSnippet } from "./sheet-snippets"

/** Writes a bbxlang tag at the cursor, or around what is selected. */
export function InsertMenu({ onInsert }: { onInsert: (snippet: SheetSnippet) => void }) {
  const { t } = useSiteI18n()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <IconPlus className="icon" aria-hidden />
        {t("dashboard:sitePages.insert.label")}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="sheet-editor__menu" finalFocus={false}>
        {SHEET_SNIPPETS.map(({ group, items }) => (
          <Fragment key={group}>
            <DropdownMenuLabel>{t(`dashboard:sitePages.insert.groups.${group}`)}</DropdownMenuLabel>
            {items.map((snippet) => (
              <DropdownMenuItem key={snippet.key} onClick={() => onInsert(snippet)}>
                {t(`dashboard:sitePages.insert.items.${snippet.key}`)}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
