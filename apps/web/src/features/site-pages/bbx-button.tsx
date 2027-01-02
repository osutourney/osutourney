"use client"

import type { FollowTarget } from "@osutourney/contracts/community"
import type { BbxOfficialProps } from "@bbxlang/react"
import { cn } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import { useContext, type ReactNode } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { listFollows } from "@/features/community/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { FOLLOW_ACTIONS } from "./follow-actions"
import { SheetContext } from "./sheet-context"

type ButtonProps = BbxOfficialProps<"button">

/** The `[button]` of a sheet, drawn as bbxlang does; the follow ones also show their state. */
export function SheetButton(props: ButtonProps) {
  const followType = props.action ? FOLLOW_ACTIONS[props.action] : undefined
  if (followType) return <FollowSheetButton {...props} followType={followType} />
  return <PlainButton {...props} />
}

function PlainButton({ href, icon, html, children }: ButtonProps) {
  const content = (
    <>
      {icon ? <span className="sheet-icon" aria-hidden dangerouslySetInnerHTML={{ __html: icon }} /> : null}
      {children}
    </>
  )
  return href ? <a {...html}>{content}</a> : <button {...html}>{content}</button>
}

function FollowSheetButton({ followType, ...props }: ButtonProps & { followType: FollowTarget["type"] }) {
  const { locale } = useContext(SheetContext)
  const { t } = useSiteI18n(locale)
  const { user } = useAuth()
  const follows = useQuery({ queryKey: ["follows"], queryFn: listFollows, enabled: Boolean(user) })
  const active = Boolean(user) && (follows.data ?? []).some((row) => row.type === followType && Number(row.id) === Number(props.value))
  const label: ReactNode = active ? t("common:community.reminding") : props.children
  return (
    <PlainButton
      {...props}
      html={{ ...props.html, "aria-pressed": active, className: cn(props.html.className, active && "is-following") }}
    >
      {label}
    </PlainButton>
  )
}
