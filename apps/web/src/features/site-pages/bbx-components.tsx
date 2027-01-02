"use client"

import type { BbxComponents, BbxHtmlAttributes, BbxOfficialProps } from "@bbxlang/react"
import { timeText } from "@bbxlang/html/runtime"
import {
  Badge,
  cn,
  CountryFlag,
  EmptyState,
  EntityAvatar,
  Fact,
  Facts,
  FileLink,
  Hero,
  ItemList,
  LinkPagination,
  ListRow,
  Matchup,
  MediaCard,
  Message,
  NavLink,
  NavLinks,
  PageHeader,
  Panel,
  SectionHeader,
  SlotChip,
  StatCard,
  StatGrid,
  Timeline,
  TimelineItem,
  TrackCard,
} from "@osutourney/ui"
import { Children, useContext, useEffect, useState, type ReactNode, type CSSProperties } from "react"
import { AudioPlayer } from "@/components/audio-player/audio-player"
import { SheetButton } from "./bbx-button"
import { SheetField } from "./bbx-field"
import { SheetFilterBar } from "./bbx-filter-bar"
import type { SITE_DRAWS } from "./bbx-sheet"
import { SheetContext } from "./sheet-context"

/*
 * Official bbxlang tags → components of `@osutourney/ui`, as in MDX. Each one only translates
 * props: a look that is missing belongs in the kit, never here, and there are no tags of ours.
 */

type Tone = NonNullable<BbxOfficialProps<"badge">["type"]>
const TONES: Record<Tone, string> = {
  neutral: "status-chip__neutral",
  primary: "status-chip__info",
  info: "status-chip__info",
  success: "status-chip__success",
  warning: "status-chip__warning",
  error: "status-chip__danger",
}

/** What the sheet wrote on the tag itself (`id=`, `class=`, `color=`…), without the look of bbxlang. */
function own({ className, id, style }: BbxHtmlAttributes) {
  const classes = className?.split(/\s+/).filter((name) => !name.startsWith("bbx-")).join(" ")
  return { id, style, className: classes || undefined }
}

const ACCENTS = ["sky", "violet", "rose", "amber", "teal"]

/** For cards, `color=` is their accent: a theme accent by name, or any CSS colour; never the text's. */
function tinted(html: BbxHtmlAttributes) {
  const { style, ...rest } = own(html)
  const { color, ...others } = style ?? {}
  if (!color) return { ...rest, style }
  if (ACCENTS.includes(color)) return { ...rest, style: others, "data-accent": color }
  return { ...rest, style: { ...others, "--hue": color } as CSSProperties, "data-hue": "" }
}

/** The content of a tag, or nothing when it only has spaces. */
const content = (children: ReactNode) =>
  Children.toArray(children).some((child) => typeof child !== "string" || child.trim()) ? children : undefined

/** An icon that `drawSheet` drew. */
function Glyph({ svg }: { svg?: string }) {
  return svg ? <span className="sheet-icon" aria-hidden dangerouslySetInnerHTML={{ __html: svg }} /> : null
}
const glyph = (svg?: string) => (svg ? <Glyph svg={svg} /> : undefined)

const ToneBadge = ({ text, tone = "neutral" }: { text?: string; tone?: Tone }) =>
  text ? <Badge variant="outline" className={TONES[tone]}>{text}</Badge> : null

/** Any text, or an ISO date, which the reader sees in their language and time zone. */
function When({ time }: { time?: string }) {
  const { locale } = useContext(SheetContext)
  const isDate = time !== undefined && /^\d{4}-\d\d-\d\d(T|$)/.test(time)
  const [shown, setShown] = useState<string | null>(null)
  useEffect(() => setShown(isDate ? timeText(time, "datetime", locale) : null), [isDate, locale, time])
  if (!time) return null
  return isDate ? <time dateTime={time}>{shown ?? time.slice(0, 16).replace("T", " ")}</time> : <>{time}</>
}
const when = (time?: string) => (time ? <When time={time} /> : undefined)

function SheetAudio({ src, html }: BbxOfficialProps<"audio">) {
  const { locale } = useContext(SheetContext)
  return (
    <div {...own(html)}>
      <AudioPlayer url={src} lng={locale} />
    </div>
  )
}

function SheetCard({ title, sub, image, icon, badge, badgeType, footer, html, children }: BbxOfficialProps<"card">) {
  const { className, ...rest } = tinted(html)
  return (
    <Panel {...rest} variant="glass" className={cn("sheet-card", className)}>
      {image ? <img className="sheet-card__cover" src={image} alt="" loading="lazy" /> : null}
      {title || sub || icon || badge ? (
        <Panel.Header>
          <div className="sheet-card__heading">
            {glyph(icon)}
            <div>
              {title ? <h3 className="sheet-card__title">{title}</h3> : null}
              {sub ? <p className="kit-text kit-text--muted">{sub}</p> : null}
            </div>
          </div>
          <ToneBadge text={badge} tone={badgeType} />
        </Panel.Header>
      ) : null}
      {content(children) ? <Panel.Body className="sheet-flow">{children}</Panel.Body> : null}
      {footer ? <Panel.Footer className="kit-text kit-text--muted">{footer}</Panel.Footer> : null}
    </Panel>
  )
}

function SheetTrack({ title, artist, sub, image, audio, href, badge, html, children }: BbxOfficialProps<"track">) {
  const { locale } = useContext(SheetContext)
  return (
    <TrackCard
      {...own(html)}
      title={title}
      artist={artist}
      subtitle={sub}
      image={image}
      href={href}
      badge={badge ? <SlotChip slot={badge} /> : undefined}
      player={audio ? <AudioPlayer url={audio} lng={locale} /> : undefined}
    >
      {content(children)}
    </TrackCard>
  )
}

/** What the site draws in a sheet: the tags of `SITE_DRAWS`. */
function avatar(title: string | undefined, image: string | undefined, shape: Parameters<typeof EntityAvatar>[0]["shape"]) {
  if (image === undefined) return undefined
  return <EntityAvatar name={title ?? ""} src={image} shape={shape} />
}

export const sheetComponents: BbxComponents & Record<(typeof SITE_DRAWS)[number], unknown> = {
  audio: SheetAudio,
  button: SheetButton,
  card: SheetCard,
  field: SheetField,
  filters: SheetFilterBar,
  track: SheetTrack,
  "empty-state": ({ title, sub, icon, html, children }) => (
    <EmptyState {...own(html)} icon={glyph(icon)} title={title} description={sub}>
      {content(children)}
    </EmptyState>
  ),
  event: ({ title, time, icon, status, html, children }) => (
    <TimelineItem {...own(html)} title={title} time={when(time)} icon={glyph(icon)} status={status}>
      {content(children)}
    </TimelineItem>
  ),
  timeline: ({ html, children }) => <Timeline {...own(html)}>{children}</Timeline>,
  fact: ({ label, icon, html, children }) => (
    <Fact {...own(html)} label={label} icon={glyph(icon)}>{children}</Fact>
  ),
  facts: ({ direction, html, children }) => (
    <Facts {...own(html)} layout={direction === "horizontal" ? "row" : "list"}>{children}</Facts>
  ),
  file: ({ name, href, size, image, icon, html }) => (
    <FileLink {...own(html)} name={name ?? ""} href={href} target="_blank" rel="noopener" size={size} image={image} icon={glyph(icon)} />
  ),
  flag: ({ code, src, title, html }) => {
    if (src) {
      return <img {...own(html)} className="country-flag__img sheet-flag" src={src} alt={title ?? code ?? ""} title={title ?? code} />
    }
    return code ? <CountryFlag code={code} name={title} size={16} /> : null
  },
  hero: ({ title, sub, image, logo, size, html, children }) => (
    <Hero {...own(html)} title={title} description={sub} image={image} logo={logo} size={size}>
      {content(children)}
    </Hero>
  ),
  items: ({ cols, html, children }) => <ItemList {...own(html)} columns={cols}>{children}</ItemList>,
  item: ({ title, sub, image, icon, href, shape, html, children }) => (
    <li {...tinted(html)}>
      <ListRow
        lead={icon && !image ? glyph(icon) : avatar(title, image, shape)}
        title={href ? <a href={href}>{title}</a> : title}
        caption={sub}
        status={content(children)}
      />
    </li>
  ),
  matchup: ({
    a, b, aScore, bScore, aImage, bImage, aFlag, bFlag, aHref, bHref, aLabel, bLabel, aColor, bColor, aFrom, bFrom,
    winner, status, time, live, href, number, title, size, html, children,
  }) => (
    <Matchup
      {...tinted(html)}
      a={{ name: a, score: aScore, image: aImage, flag: aFlag, href: aHref, label: aLabel, color: aColor, from: aFrom }}
      b={{ name: b, score: bScore, image: bImage, flag: bFlag, href: bHref, label: bLabel, color: bColor, from: bFrom }}
      winner={winner}
      status={status}
      time={when(time)}
      live={live}
      href={href}
      number={number}
      title={title}
      size={size}
    >
      {content(children)}
    </Matchup>
  ),
  "media-card": ({ title, sub, image, href, badge, layout, html, children }) => (
    <MediaCard {...tinted(html)} title={title} subtitle={sub} image={image} href={href} badge={badge} layout={layout}>
      {content(children)}
    </MediaCard>
  ),
  menu: ({ variant, label, html, children }) => (
    <NavLinks {...own(html)} variant={variant} aria-label={label}>{children}</NavLinks>
  ),
  "menu-item": ({ href, current, icon, badge, html, children }) => (
    <NavLink {...own(html)} href={href} current={current} icon={glyph(icon)} badge={badge}>{children}</NavLink>
  ),
  message: ({ author, avatar, href, badge, time, side, variant, html, children }) => (
    <Message {...own(html)} author={author ?? ""} avatar={avatar} href={href} badge={badge} time={when(time)} side={side} variant={variant}>
      {children}
    </Message>
  ),
  "page-header": ({ title, sub, image, icon, back, backLabel, html, children }) => (
    <PageHeader
      {...own(html)}
      title={title}
      description={sub}
      media={image ? <EntityAvatar name={title ?? ""} src={image} size="lg" /> : glyph(icon)}
      back={back ? { href: back, label: backLabel } : undefined}
      actions={content(children)}
    />
  ),
  pagination: ({ page = 1, pages = 1, href, label, prevLabel = "", nextLabel = "", from, to, total, range, html }) => (
    <LinkPagination
      {...own(html)}
      page={page}
      pages={pages}
      hrefOf={(target) => (href ?? "").replaceAll("{page}", String(target))}
      aria-label={label}
      previousLabel={prevLabel}
      nextLabel={nextLabel}
      range={
        total === undefined ? undefined : (range ?? "{from}–{to} / {total}")
          .replace("{from}", String(from ?? "")).replace("{to}", String(to ?? "")).replace("{total}", String(total))
      }
    />
  ),
  "section-header": ({ title, sub, icon, badge, badgeType, html, children }) => (
    <SectionHeader
      {...own(html)}
      title={title}
      description={sub}
      icon={glyph(icon)}
      badge={<ToneBadge text={badge} tone={badgeType} />}
      actions={content(children)}
    />
  ),
  stats: ({ cols, html, children }) => <StatGrid {...own(html)} columns={cols}>{children}</StatGrid>,
  stat: ({ label, value, sub, icon, trend, href, html }) => (
    <StatCard {...tinted(html)} label={label} value={value} hint={sub} icon={glyph(icon)} trend={trend} href={href} />
  ),
}
