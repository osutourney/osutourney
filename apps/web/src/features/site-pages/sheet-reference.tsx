"use client"

import type { ComponentInfo } from "@bbxlang/html/editor"
import { BBX_SITE_ACTIONS } from '@osutourney/contracts/bbx-actions';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  IconButton,
} from "@osutourney/ui"
import { IconBook } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Collapsible>
      <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>{title}</CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  )
}

/** Components, actions and data a sheet can use, in a drawer. */
export function SheetReference({ components, data }: { components: ComponentInfo[]; data: unknown }) {
  const { t } = useSiteI18n()
  const label = t("dashboard:sitePages.reference")
  return (
    <Sheet>
      <SheetTrigger render={<IconButton variant="ghost" size="icon-sm" aria-label={label} title={label} />}>
        <IconBook aria-hidden />
      </SheetTrigger>
      <SheetContent side="right" className="sheet-reference">
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
        </SheetHeader>
        <div className="sheet-reference__body">
          <Section title={t("dashboard:sitePages.components")}>
            <ul>
              {components.map((component) => (
                <li key={component.name}>
                  <code>
                    [{component.name}
                    {component.attrs.map((attr) => ` ${attr.name}`).join("")}]
                  </code>
                  {component.doc ? <small> — {component.doc}</small> : null}
                </li>
              ))}
            </ul>
          </Section>
          <Section title={t("dashboard:sitePages.actions")}>
            <ul>
              {BBX_SITE_ACTIONS.map((action) => (
                <li key={action.name}>
                  <code>
                    [{action.type} action={action.name}]
                  </code>
                  <small> — {action.doc}</small>
                </li>
              ))}
            </ul>
          </Section>
          <Section title={t("dashboard:sitePages.context")}>
            <pre className="sheet-reference__json">{data ? JSON.stringify(data, null, 2) : "…"}</pre>
          </Section>
        </div>
      </SheetContent>
    </Sheet>
  )
}
