"use client"

import { IconInfoCircle } from "@tabler/icons-react"
import {
  Field,
  FieldDescription,
  FieldLabel,
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@osutourney/ui"
import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./form-field.css"

export type FormFieldOptionHelp = {
  label: string
  description: string
}

type FormFieldProps = {
  label: ReactNode
  /** Shown between the label and the control. */
  description?: ReactNode
  /** Extra copy for the info tooltip (used alone or above option help). */
  info?: ReactNode
  /** Per-option explanations for selects; shown in the info tooltip. */
  optionsHelp?: FormFieldOptionHelp[]
  /** Marks the field group invalid (red label) for validation feedback. */
  invalid?: boolean
  children: ReactNode
  className?: string
}

/** Settings/form field: optional description under the label, optional info tooltip (ideal for select values). */
export function FormField({
  label,
  description,
  info,
  optionsHelp,
  invalid,
  children,
  className,
}: FormFieldProps) {
  const { t } = useSiteI18n()
  const hasOptions = Boolean(optionsHelp?.length)
  const showInfo = info != null || hasOptions

  return (
    <Field className={className} data-invalid={invalid ? "true" : undefined}>
      <div className="form-field__label-row">
        <FieldLabel>{label}</FieldLabel>
        {showInfo ? (
          <TooltipProvider delay={200}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="form-field__info"
                    aria-label={t("common:fieldInfo")}
                  />
                }
              >
                <IconInfoCircle size={14} stroke={1.75} />
              </TooltipTrigger>
              <TooltipContent side="top" align="start" className="form-field__tooltip">
                {info != null ? <div className="form-field__tooltip-lead">{info}</div> : null}
                {hasOptions ? (
                  <ul className="form-field__options">
                    {optionsHelp!.map((option) => (
                      <li key={option.label} className="form-field__option">
                        <span className="form-field__option-label">{option.label}</span>
                        <span className="form-field__option-desc">{option.description}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : null}
      </div>
      {description != null ? <FieldDescription>{description}</FieldDescription> : null}
      {children}
    </Field>
  )
}
