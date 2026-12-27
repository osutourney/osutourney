"use client"

import { IconCheck } from "@tabler/icons-react"
import type { ReactNode } from "react"
import { cn, type ClassValue } from "../lib/cn"

export type StepsProps = {
  className?: ClassValue
  "aria-label": string
  children: ReactNode
}

export function Steps({ className, children, "aria-label": ariaLabel }: StepsProps) {
  return (
    <nav className={cn("steps", className as ClassValue)} aria-label={ariaLabel}>
      {children}
    </nav>
  )
}

export type StepButtonProps = {
  className?: ClassValue
  active?: boolean
  done?: boolean
  index: number
  label: ReactNode
  disabled?: boolean
  onClick?: () => void
}

export function StepButton({
  className,
  active,
  done,
  index,
  label,
  disabled,
  onClick,
}: StepButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "steps__btn",
        active && "steps__btn--active",
        done && "steps__btn--done",
        className as ClassValue,
      )}
      aria-current={active ? "step" : undefined}
      disabled={disabled && !onClick}
      onClick={onClick}
    >
      <span className="steps__num">
        {done ? <IconCheck size={12} aria-hidden /> : index + 1}
      </span>
      <span className="steps__label">{label}</span>
    </button>
  )
}