"use client"

import {
  IconCheck,
  IconDeviceDesktop,
  IconMoon,
  IconSun,
  IconTrophy,
} from "@tabler/icons-react"
import type { ReactNode } from "react"
import { cn } from "../lib/cn"
import { Stack } from "../kit/stack"
import { Button } from "./button"
import { CountryFlag } from "./country-flag"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./dropdown-menu"

export type ThemeChoice = "light" | "dark" | "system"

export type LocaleMenuOption<T extends string = string> = {
  code: T
  label: string
  region: string
}

export function BrandMark({
  name = "OsuTourney",
  suffix,
  className,
}: {
  name?: string
  suffix?: ReactNode
  className?: string
}) {
  return (
    <span className={cn("ui-brand", className)}>
      <span className="ui-brand__logo" aria-hidden>
        <IconTrophy />
      </span>
      <span className="ui-brand__name">{name}</span>
      {suffix}
    </span>
  )
}

export function LocaleMenu<T extends string = string>({
  value,
  options,
  label,
  onChange,
  triggerClassName,
}: {
  value: T
  options: readonly LocaleMenuOption<T>[]
  label: string
  onChange: (code: T) => void
  triggerClassName?: string
}) {
  const active = options.find((opt) => opt.code === value) ?? options[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn("ui-nav-tool-btn", triggerClassName)}
            aria-label={label}
          />
        }
      >
        {active ? <CountryFlag code={active.region} circle size={20} /> : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="ui-nav-menu">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {options.map((opt) => (
            <DropdownMenuItem
              key={opt.code}
              className="ui-nav-menu__item--spread"
              onClick={() => onChange(opt.code)}
            >
              <Stack as="span" row spacing="tight">
                <CountryFlag code={opt.region} circle size={20} />
                <span>{opt.label}</span>
              </Stack>
              {value === opt.code ? <IconCheck /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ThemeMenu({
  theme,
  onChange,
  labels,
  triggerClassName,
}: {
  theme: ThemeChoice
  onChange: (next: ThemeChoice) => void
  labels: {
    label: string
    light: string
    dark: string
    system: string
  }
  triggerClassName?: string
}) {
  const items: { id: ThemeChoice; label: string; icon: ReactNode }[] = [
    { id: "light", label: labels.light, icon: <IconSun size={16} aria-hidden /> },
    { id: "dark", label: labels.dark, icon: <IconMoon size={16} aria-hidden /> },
    { id: "system", label: labels.system, icon: <IconDeviceDesktop size={16} aria-hidden /> },
  ]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn("ui-nav-tool-btn ui-nav-theme-btn", triggerClassName)}
            aria-label={labels.label}
          />
        }
      >
        <IconSun className="ui-nav-theme-icon--light" aria-hidden />
        <IconMoon className="ui-nav-theme-icon--dark" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="ui-nav-menu">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{labels.label}</DropdownMenuLabel>
          {items.map((item) => (
            <DropdownMenuItem
              key={item.id}
              className="ui-nav-menu__item--spread"
              onClick={() => onChange(item.id)}
            >
              <Stack as="span" row spacing="tight">
                {item.icon}
                <span>{item.label}</span>
              </Stack>
              {theme === item.id ? <IconCheck /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
