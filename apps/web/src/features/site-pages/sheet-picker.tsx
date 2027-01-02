"use client"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@osutourney/ui"
import { IconChevronDown, IconFiles } from "@tabler/icons-react"
import { Fragment, type ReactNode } from "react"

export type SheetPickerGroup = {
  label?: string
  items: ReadonlyArray<{ key: string; label: string; status?: ReactNode; onSelect: () => void }>
}

/** Which sheet is being edited, with the state of each one. */
export function SheetPicker({ current, active, groups }: { current: string; active: string; groups: SheetPickerGroup[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <IconFiles className="icon" aria-hidden />
        <span className="sheet-editor__current">{current}</span>
        <IconChevronDown className="icon" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="sheet-editor__menu">
        {groups.map((group, index) => (
          <Fragment key={group.label ?? index}>
            {group.label ? <DropdownMenuLabel>{group.label}</DropdownMenuLabel> : null}
            {group.items.map((item) => (
              <DropdownMenuItem
                key={item.key}
                className="sheet-editor__menu-item"
                aria-current={item.key === active ? "page" : undefined}
                onClick={item.onSelect}
              >
                <span>{item.label}</span>
                {item.status}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
