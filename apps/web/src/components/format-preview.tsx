"use client"

import {
  describeFormat,
  formatFlow,
  summarizeFormat,
  type FormatInput,
} from '@osutourney/contracts/format-summary';
import { IconAlertTriangle, IconArrowRight } from "@tabler/icons-react"
import { Fragment, useMemo } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./format-preview.css"

/** How the tournament will play out, in the same words players read on the site. */
export function FormatPreview({ input }: { input: FormatInput }) {
  const { t } = useSiteI18n()
  const { flow, steps, warnings } = useMemo(() => {
    const summary = summarizeFormat(input)
    return { flow: formatFlow(summary), steps: describeFormat(summary), warnings: summary.warnings }
  }, [input])

  return (
    <section className="format-preview" aria-label={t("dashboard:formatPreset.preview")}>
      <p className="format-preview__flow">
        {flow.map((stage, index) => (
          <Fragment key={index}>
            {index > 0 ? <IconArrowRight size={16} aria-hidden className="format-preview__arrow" /> : null}
            <span>{stage.map((line) => t(line.key, line.vars)).join(" + ")}</span>
          </Fragment>
        ))}
      </p>
      {warnings.length > 0 ? (
        <ul className="format-preview__warnings" role="status">
          {warnings.map((line) => (
            <li key={line.key}>
              <IconAlertTriangle size={16} aria-hidden />
              <span>{t(line.key, line.vars)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="format-preview__steps">
        {steps.map((step) => (
          <li key={step.kind}>
            <p className="format-preview__title">{t(step.title.key)}</p>
            <ul className="format-preview__lines">
              {step.lines.map((line, index) => (
                <li key={index}>{t(line.key, line.vars)}</li>
              ))}
              {step.tiebreakers.length > 0 ? (
                <li>
                  {t("edition.formatGuide.tiebreakers")}: {step.tiebreakers.map((item) => t(item.key)).join(" → ")}
                </li>
              ) : null}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}
