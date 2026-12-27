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
import { Fragment, type RefObject } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { insertSnippet, SHEET_SNIPPETS, type SheetSnippet } from "./sheet-snippets"

/** Writes a bbxlang tag at the cursor of `field`, or around what is selected in it. */
export function InsertMenu({
  field,
  code,
  onCode,
}: {
  field: RefObject<HTMLTextAreaElement | null>
  code: string
  onCode: (code: string) => void
}) {
  const { t } = useSiteI18n()

  function insert(snippet: SheetSnippet) {
    const el = field.current
    if (!el) return
    const { selectionStart: start, selectionEnd: end } = el
    const result = insertSnippet(code, start, end, snippet, t("dashboard:sitePages.insert.example"))
    // After the menu gives the focus back to its button.
    setTimeout(() => {
      el.focus()
      el.setSelectionRange(start, end)
      // Typed by the browser, so Ctrl+Z undoes it; setting the value would clear the history.
      if (!document.execCommand("insertText", false, result.text)) {
        onCode(code.slice(0, start) + result.text + code.slice(end))
      }
      requestAnimationFrame(() => el.setSelectionRange(result.selectStart, result.selectEnd))
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <IconPlus className="icon" />
        {t("dashboard:sitePages.insert.label")}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="site-pages-editor__insert" finalFocus={false}>
        {SHEET_SNIPPETS.map(({ group, items }) => (
          <Fragment key={group}>
            <DropdownMenuLabel>{t(`dashboard:sitePages.insert.groups.${group}`)}</DropdownMenuLabel>
            {items.map((snippet) => (
              <DropdownMenuItem key={snippet.key} onClick={() => insert(snippet)}>
                {t(`dashboard:sitePages.insert.items.${snippet.key}`)}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
