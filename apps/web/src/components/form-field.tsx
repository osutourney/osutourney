"use client"

import { Field, FieldDescription, FieldHint, FieldLabel } from "@osutourney/ui"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./form-field.css"

export type FormFieldOptionHelp = {
  label: string
  description: string
}

type FormFieldProps = {
  label: ReactNode
  /** Explanation of the field. It lives in the "?" popover next to the label, not under it. */
  description?: ReactNode
  /** Extra copy for the same popover (after `description`). */
  info?: ReactNode
  /** Per-option explanations for selects; shown in the same popover. */
  optionsHelp?: FormFieldOptionHelp[]
  /** Short text that must stay visible under the control (computed values, warnings). */
  note?: ReactNode
  /** Marks the field group invalid (red label) for validation feedback. */
  invalid?: boolean
  children: ReactNode
  className?: string
}

/**
 * Form field: short label, a "?" with the explanation and per-option help, then the control.
 * Descriptions never render under the label: the form stays compact and scannable.
 */
export function FormField({
  label,
  description,
  info,
  optionsHelp,
  note,
  invalid,
  children,
  className,
}: FormFieldProps) {
  const { t } = useSiteI18n()
  const lead =
    description != null || info != null ? (
      <>
        {description}
        {description != null && info != null ? <br /> : null}
        {info}
      </>
    ) : null

  return (
    <Field className={className} data-invalid={invalid ? "true" : undefined}>
      <div className="form-field__label-row">
        <FieldLabel>{label}</FieldLabel>
        <FieldHint
          label={typeof label === "string" ? label : t("common:fieldInfo")}
          options={optionsHelp}
        >
          {lead}
        </FieldHint>
      </div>
      {children}
      {note != null ? <FieldDescription>{note}</FieldDescription> : null}
    </Field>
  )
}
