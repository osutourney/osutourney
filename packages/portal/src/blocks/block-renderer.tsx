"use client"

import type {
  EditionPortalDto,
  PortalBlockDto,
  PortalBlockStyleDto,
  PortalPageDto,
} from "@osutourney/contracts"
import { Button } from "@osutourney/ui"
import {
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import {
  applyPortalTokens,
  formatPortalFieldValue,
  readPortalPath,
  selectPortalCollectionItems,
  type PortalCollectionQuery,
} from "../data-bindings"
import { PortalItemScope, usePortalDataBag, usePortalItem } from "../data-context"
import { PortalRichText } from "../rich-text"
import {
  cssPropsToDeclaration,
  mergePortalStyles,
  portalBreakpointCss,
  styleToCss,
} from "../style-to-css"

export type PortalBreakpoint = "desktop" | "tablet" | "mobile"

export type EmbedData = {
  roster?: Array<{ id: string; label: string; division_id?: string }>
  schedule?: Array<{
    id: string
    label: string
    when?: string
    href?: string
    status?: string
    kind?: "round" | "match"
    meta?: string
    division_id?: string
  }>
  standings?: Array<{
    id: string
    label: string
    value?: string
    href?: string
    division_id?: string
  }>
  mappools?: Array<{
    id: string
    label: string
    coverUrl?: string
    roundLabel?: string
    status?: string
    starRatingMin?: string
    starRatingMax?: string
    division_id?: string
    maps?: Array<{
      id: string
      slot: string
      title: string
      coverUrl?: string
      artist?: string
      starRating?: string
    }>
  }>
}

export type PortalTranslate = (key: string, vars?: Record<string, string | number>) => string

export type PortalModuleRenderContext = {
  block: PortalBlockDto
  embeds?: EmbedData
  t?: PortalTranslate
}

export type PortalBlockRendererProps = {
  block: PortalBlockDto
  embeds?: EmbedData
  className?: string
  /** Resolves `props.i18nKey` for seeded default blocks. */
  t?: PortalTranslate
  hiddenBlockTypes?: string[]
  /** Renders `module_*` blocks via host app islands. */
  renderModule?: (ctx: PortalModuleRenderContext) => ReactNode
  breakpoint?: PortalBreakpoint
  components?: EditionPortalDto["components"]
}

function resolveBlockStyle(
  block: PortalBlockDto,
  breakpoint: PortalBreakpoint = "desktop",
): PortalBlockStyleDto {
  const overlay =
    breakpoint === "tablet"
      ? block.styleByBreakpoint?.tablet
      : breakpoint === "mobile"
        ? block.styleByBreakpoint?.mobile
        : undefined
  return mergePortalStyles(block.style, overlay)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function localized(
  props: Record<string, unknown>,
  key: "text" | "label",
  t?: PortalTranslate,
): string {
  const i18nKey = props.i18nKey
  if (typeof i18nKey === "string" && i18nKey && t) return t(i18nKey)
  const value = props[key]
  return typeof value === "string" ? value : ""
}

function localizedWithItem(
  props: Record<string, unknown>,
  key: "text" | "label",
  t: PortalTranslate | undefined,
  item: ReturnType<typeof usePortalItem>,
): string {
  return applyPortalTokens(localized(props, key, t), item)
}

function BlockShell({
  style,
  className,
  children,
  block,
  blockId,
  styleStates,
  styleByBreakpoint,
}: {
  style?: CSSProperties
  className?: string
  children?: ReactNode
  block?: PortalBlockDto
  blockId?: string
  styleStates?: PortalBlockDto["styleStates"]
  styleByBreakpoint?: PortalBlockDto["styleByBreakpoint"]
}) {
  const reactId = useId()
  const resolvedId = blockId ?? block?.id
  const resolvedStates = styleStates ?? block?.styleStates
  const resolvedBreakpoints = styleByBreakpoint ?? block?.styleByBreakpoint
  const scopeId = resolvedId ? `pb-${resolvedId}` : `pb${reactId.replace(/:/g, "")}`
  const scopeSelector = `[data-portal-block="${scopeId}"]`
  const dynamicCss = useMemo(() => {
    const rules: string[] = []
    if (resolvedStates?.hover) {
      const decl = cssPropsToDeclaration(styleToCss(resolvedStates.hover))
      if (decl) rules.push(`${scopeSelector}:hover{${decl}}`)
    }
    if (resolvedStates?.focus) {
      const decl = cssPropsToDeclaration(styleToCss(resolvedStates.focus))
      if (decl) rules.push(`${scopeSelector}:focus-within{${decl}}`)
    }
    const bpCss = portalBreakpointCss(scopeSelector, resolvedBreakpoints)
    if (bpCss) rules.push(bpCss)
    return rules.join("")
  }, [resolvedBreakpoints, resolvedStates, scopeSelector])

  return (
    <div
      className={["portal-block", className].filter(Boolean).join(" ")}
      style={style}
      data-portal-block={scopeId}
    >
      {dynamicCss ? <style>{dynamicCss}</style> : null}
      {children}
    </div>
  )
}

function boxLayoutStyle(props: Record<string, unknown>): CSSProperties {
  const layout = props.layout === "row" || props.layout === "grid" ? props.layout : "stack"
  const css: CSSProperties = { display: "flex" }
  if (layout === "stack") {
    css.flexDirection = "column"
  } else if (layout === "row") {
    css.flexDirection = "row"
    css.flexWrap = props.wrap === false ? "nowrap" : "wrap"
  } else {
    css.display = "grid"
    const columns = props.columns === 2 || props.columns === 3 || props.columns === 4 ? props.columns : 2
    css.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`
  }
  if (props.gap !== undefined) css.gap = props.gap as string | number
  if (
    props.alignItems === "start"
    || props.alignItems === "center"
    || props.alignItems === "end"
    || props.alignItems === "stretch"
  ) {
    css.alignItems =
      props.alignItems === "start"
        ? "flex-start"
        : props.alignItems === "end"
          ? "flex-end"
          : props.alignItems
  }
  if (
    props.justifyContent === "start"
    || props.justifyContent === "center"
    || props.justifyContent === "end"
    || props.justifyContent === "space-between"
  ) {
    css.justifyContent =
      props.justifyContent === "start"
        ? "flex-start"
        : props.justifyContent === "end"
          ? "flex-end"
          : props.justifyContent
  }
  return css
}

function filterByDivision<T extends { division_id?: string }>(
  rows: T[] | undefined,
  divisionId: unknown,
): T[] {
  const list = rows ?? []
  if (divisionId == null || divisionId === "") return list
  const wanted = String(divisionId)
  return list.filter((row) => !row.division_id || row.division_id === wanted)
}

function LazyVideoFacade({
  block,
  style,
  title,
  poster,
  embedSrc,
  autoplay,
}: {
  block?: PortalBlockDto
  style: CSSProperties
  title?: string
  poster?: string | null
  embedSrc: string
  autoplay?: boolean
}) {
  const [active, setActive] = useState(false)
  useEffect(() => {
    if (!autoplay || active) return
    const node = document.createElement("div")
    // Prefer click-to-play; autoplay still waits until visible.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActive(true)
          observer.disconnect()
        }
      },
      { rootMargin: "120px" },
    )
    const host = document.getElementById(`portal-video-facade-${embedSrc}`)
    if (host) observer.observe(host)
    return () => {
      observer.disconnect()
      node.remove()
    }
  }, [autoplay, active, embedSrc])

  if (active) {
    return (
      <BlockShell block={block} style={style} className="portal-video">
        <iframe
          className="portal-video__media"
          src={embedSrc}
          title={title || "Video"}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            border: 0,
          }}
        />
      </BlockShell>
    )
  }

  return (
    <BlockShell block={block} style={style} className="portal-video portal-video--facade">
      <button
        id={`portal-video-facade-${embedSrc}`}
        type="button"
        className="portal-video__facade"
        onClick={() => setActive(true)}
        aria-label={title || "Play video"}
        style={poster ? { backgroundImage: `url(${poster})` } : undefined}
      >
        <span className="portal-video__play">Play</span>
      </button>
    </BlockShell>
  )
}

export function PortalBlockRenderer({
  block,
  embeds,
  t,
  hiddenBlockTypes = [],
  renderModule,
  breakpoint = "desktop",
  components,
}: PortalBlockRendererProps) {
  const dataBag = usePortalDataBag()
  const item = usePortalItem()
  if (hiddenBlockTypes.includes(block.type)) return null

  const style = styleToCss(resolveBlockStyle(block, breakpoint))
  const props = asRecord(block.props)

  if (block.type === "instance") {
    const componentId = typeof props.componentId === "string" ? props.componentId : ""
    const variantId = typeof props.variantId === "string" ? props.variantId : ""
    const component = (components ?? []).find((item) => item.id === componentId)
    const master = variantId
      ? component?.variants.find((variant) => variant.id === variantId)?.master ?? component?.master
      : component?.master
    if (!master) return null
    return (
      <PortalBlockRenderer
        block={{
          ...master,
          id: block.id,
          style: mergePortalStyles(master.style, resolveBlockStyle(block, breakpoint)),
          styleStates: {
            hover: mergePortalStyles(master.styleStates?.hover, block.styleStates?.hover),
            focus: mergePortalStyles(master.styleStates?.focus, block.styleStates?.focus),
          },
          styleByBreakpoint: {
            tablet: mergePortalStyles(
              master.styleByBreakpoint?.tablet,
              block.styleByBreakpoint?.tablet,
            ),
            mobile: mergePortalStyles(
              master.styleByBreakpoint?.mobile,
              block.styleByBreakpoint?.mobile,
            ),
          },
        }}
        embeds={embeds}
        t={t}
        hiddenBlockTypes={hiddenBlockTypes}
        renderModule={renderModule}
        breakpoint={breakpoint}
        components={components}
      />
    )
  }

  switch (block.type) {
    case "box": {
      const layout = props.layout === "row" || props.layout === "grid" ? props.layout : "stack"
      const children = Array.isArray(block.children) ? block.children : []
      return (
        <BlockShell
          block={block}
          style={{ ...style, ...boxLayoutStyle(props) }}
          className={`portal-box portal-box--${layout}`}
        >
          {children.map((child) => (
            <PortalBlockRenderer
              key={child.id}
              block={child}
              embeds={embeds}
              t={t}
              hiddenBlockTypes={hiddenBlockTypes}
              renderModule={renderModule}
              breakpoint={breakpoint}
              components={components}
            />
          ))}
        </BlockShell>
      )
    }
    case "collection": {
      const layout = props.layout === "row" || props.layout === "grid" ? props.layout : "stack"
      const children = Array.isArray(block.children) ? block.children : []
      const query: PortalCollectionQuery = {
        source: typeof props.source === "string" ? props.source : "matches",
        limit: typeof props.limit === "number" ? props.limit : undefined,
        division_id:
          typeof props.division_id === "number" || typeof props.division_id === "string"
            ? props.division_id
            : undefined,
        filter: props.filter && typeof props.filter === "object" && !Array.isArray(props.filter)
          ? (props.filter as PortalCollectionQuery["filter"])
          : undefined,
        sort: typeof props.sort === "string" ? props.sort : undefined,
        live: props.live === true,
      }
      const rawItems = dataBag?.itemsForSource(query.source) ?? []
      const items = selectPortalCollectionItems(rawItems, query)
      const emptyText =
        typeof props.emptyText === "string" && props.emptyText.trim()
          ? props.emptyText
          : t
            ? t("dashboard:portal.collectionEmpty")
            : "Nothing to show yet."
      return (
        <BlockShell
          block={block}
          style={{ ...style, ...boxLayoutStyle(props) }}
          className={`portal-collection portal-collection--${layout} portal-box portal-box--${layout}`}
        >
          {dataBag?.loading && !items.length ? (
            <p className="portal-embed__empty">{t ? t("dashboard:portal.collectionLoading") : "Loading…"}</p>
          ) : null}
          {!dataBag?.loading && !items.length ? (
            <p className="portal-embed__empty">{emptyText}</p>
          ) : null}
          {items.map((row) => (
            <PortalItemScope key={row.id} item={row}>
              <div className="portal-collection__item">
                {children.map((child) => (
                  <PortalBlockRenderer
                    key={`${row.id}-${child.id}`}
                    block={child}
                    embeds={embeds}
                    t={t}
                    hiddenBlockTypes={hiddenBlockTypes}
                    renderModule={renderModule}
                    breakpoint={breakpoint}
                    components={components}
                  />
                ))}
              </div>
            </PortalItemScope>
          ))}
        </BlockShell>
      )
    }
    case "field": {
      const path = typeof props.path === "string" ? props.path : "label"
      const variant = typeof props.variant === "string" ? props.variant : "text"
      const fallback = typeof props.fallback === "string" ? props.fallback : ""
      const value = readPortalPath(item, path)
      const hrefPath = typeof props.hrefPath === "string" ? props.hrefPath : undefined
      const hrefRaw = hrefPath ? readPortalPath(item, hrefPath) : undefined
      const href = typeof hrefRaw === "string" && /^https?:\/\//i.test(hrefRaw) ? hrefRaw : undefined
      if (variant === "image" || variant === "avatar") {
        const src = typeof value === "string" && value ? value : null
        if (!src) return null
        return (
          <BlockShell block={block} style={style} className={`portal-field portal-field--${variant}`}>
            <img
              className={variant === "avatar" ? "portal-field__avatar" : "portal-field__image"}
              src={src}
              alt=""
              loading="lazy"
            />
          </BlockShell>
        )
      }
      const text = formatPortalFieldValue(value, variant, fallback)
      if (!text && variant !== "score") return null
      const body =
        variant === "chip" ? (
          <span className="portal-field__chip">{text}</span>
        ) : variant === "score" ? (
          <span className="portal-field__score">{text || "–"}</span>
        ) : variant === "link" && href ? (
          <a className="portal-field__link" href={href} rel="noreferrer">
            {text || href}
          </a>
        ) : (
          <span className="portal-field__text">{text}</span>
        )
      return (
        <BlockShell block={block} style={style} className={`portal-field portal-field--${variant}`}>
          {body}
        </BlockShell>
      )
    }
    case "spacer":
      return (
        <BlockShell block={block} style={{ height: style.height ?? "1.5rem", ...style }} className="portal-spacer" />
      )
    case "divider":
      return (
        <BlockShell block={block} style={style}>
          <hr
            className="portal-divider"
            style={props.thickness ? { borderTopWidth: props.thickness as string | number } : undefined}
          />
        </BlockShell>
      )
    case "heading": {
      const level = props.level === 1 || props.level === 3 ? props.level : 2
      const Tag = (`h${level}` as "h1" | "h2" | "h3")
      return (
        <BlockShell block={block} style={style}>
          <Tag className={`portal-heading portal-heading--${level}`}>
            <PortalRichText text={localizedWithItem(props, "text", t, item)} />
          </Tag>
        </BlockShell>
      )
    }
    case "text":
      return (
        <BlockShell block={block} style={style}>
          <p className="portal-text">
            <PortalRichText text={localizedWithItem(props, "text", t, item)} />
          </p>
        </BlockShell>
      )
    case "image": {
      const bound =
        typeof props.srcField === "string" && props.srcField
          ? readPortalPath(item, props.srcField)
          : null
      const src =
        typeof bound === "string" && bound
          ? bound
          : typeof props.src === "string"
            ? props.src
            : null
      if (!src) return null
      return (
        <BlockShell block={block} style={style}>
          <img
            className="portal-image"
            src={src}
            alt={typeof props.alt === "string" ? props.alt : ""}
            style={{ objectFit: props.objectFit === "contain" ? "contain" : "cover" }}
            loading={props.loading === "eager" ? "eager" : "lazy"}
            decoding={
              props.decoding === "sync" || props.decoding === "auto" ? props.decoding : "async"
            }
            fetchPriority={
              props.fetchPriority === "high" || props.fetchPriority === "low" || props.fetchPriority === "auto"
                ? props.fetchPriority
                : undefined
            }
          />
        </BlockShell>
      )
    }
    case "video": {
      const src = typeof props.src === "string" ? props.src : null
      if (!src) return null
      const aspect =
        props.aspectRatio === "4:3"
          ? "4 / 3"
          : props.aspectRatio === "1:1"
            ? "1 / 1"
            : props.aspectRatio === "9:16"
              ? "9 / 16"
              : "16 / 9"
      const wrapStyle: CSSProperties = {
        ...style,
        aspectRatio: aspect,
        width: "100%",
        position: "relative",
        overflow: "hidden",
      }
      if (props.provider === "file") {
        return (
          <BlockShell block={block} style={wrapStyle} className="portal-video">
            <video
              className="portal-video__media"
              src={src}
              poster={typeof props.poster === "string" ? props.poster : undefined}
              title={typeof props.title === "string" ? props.title : undefined}
              autoPlay={props.autoplay === true}
              muted={props.muted !== false}
              loop={props.loop === true}
              controls={props.controls !== false}
              preload={
                props.preload === "none" || props.preload === "auto" ? props.preload : "metadata"
              }
              playsInline
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </BlockShell>
        )
      }
      const embedSrc =
        props.provider === "vimeo"
          ? `https://player.vimeo.com/video/${encodeURIComponent(src)}`
          : src.includes("http")
            ? src
            : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(src)}`
      if (props.lazy !== false) {
        return (
          <LazyVideoFacade
            block={block}
            style={wrapStyle}
            title={typeof props.title === "string" ? props.title : undefined}
            poster={typeof props.poster === "string" ? props.poster : null}
            embedSrc={embedSrc}
            autoplay={props.autoplay === true}
          />
        )
      }
      return (
        <BlockShell block={block} style={wrapStyle} className="portal-video">
          <iframe
            className="portal-video__media"
            src={embedSrc}
            title={typeof props.title === "string" ? props.title : "Video"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              border: 0,
            }}
          />
        </BlockShell>
      )
    }
    case "button": {
      const label = localizedWithItem(props, "label", t, item)
      if (!label) return null
      const urlRaw = typeof props.url === "string" ? props.url : null
      const url = urlRaw ? applyPortalTokens(urlRaw, item) : null
      return (
        <BlockShell block={block} style={style}>
          <Button
            variant={
              props.variant === "outline"
                ? "outline"
                : props.variant === "ghost"
                  ? "ghost"
                  : "default"
            }
            render={
              <a href={url ?? "#"} rel="noreferrer" target={url ? "_blank" : undefined} />
            }
          >
            {label}
          </Button>
        </BlockShell>
      )
    }
    case "hero": {
      const variant = props.variant === "panel" ? "panel" : "banner"
      const useBrand = props.useBrandBanner !== false
      const imageUrl = typeof props.imageUrl === "string" ? props.imageUrl : null
      const title =
        typeof props.i18nKey === "string" && t ? t(props.i18nKey) : String(props.title ?? "")
      const subtitle =
        typeof props.i18nSubtitleKey === "string" && t
          ? t(props.i18nSubtitleKey)
          : String(props.subtitle ?? "")
      const ctaLabel =
        typeof props.i18nCtaKey === "string" && t
          ? t(props.i18nCtaKey)
          : String(props.ctaLabel ?? "")
      const ctaUrl = typeof props.ctaUrl === "string" ? props.ctaUrl : null
      if (variant === "banner") {
        return (
          <BlockShell block={block} style={style} className="portal-hero portal-hero--banner">
            {imageUrl ? (
              <img className="portal-hero__art" src={imageUrl} alt="" />
            ) : useBrand ? (
              <div className="portal-hero__art-fallback" aria-hidden />
            ) : null}
            <div className="portal-hero__veil" aria-hidden />
            <div className="portal-hero__copy">
              {title ? <h1 className="portal-hero__title">{title}</h1> : null}
              {subtitle ? (
                <p className="portal-hero__subtitle">
                  <PortalRichText text={subtitle} />
                </p>
              ) : null}
              {ctaLabel && ctaUrl ? (
                <Button render={<a href={ctaUrl} />}>{ctaLabel}</Button>
              ) : null}
            </div>
          </BlockShell>
        )
      }
      return (
        <BlockShell block={block} style={style} className="portal-hero">
          {imageUrl ? <img className="portal-hero__media" src={imageUrl} alt="" /> : null}
          {title ? <h1 className="portal-hero__title">{title}</h1> : null}
          {subtitle ? (
            <p className="portal-hero__subtitle">
              <PortalRichText text={subtitle} />
            </p>
          ) : null}
          {ctaLabel && ctaUrl ? (
            <Button render={<a href={ctaUrl} />}>{ctaLabel}</Button>
          ) : null}
        </BlockShell>
      )
    }
    case "form": {
      const layout = props.layout === "row" || props.layout === "grid" ? props.layout : "stack"
      const children = Array.isArray(block.children) ? block.children : []
      const formAction = typeof props.action === "string" ? props.action : undefined
      return (
        <BlockShell
          block={block}
          style={{ ...style, ...boxLayoutStyle(props) }}
          className={`portal-form portal-box portal-box--${layout}`}
        >
          <form
            className="portal-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!formAction || !dataBag?.runAction) return
              const fd = new FormData(event.currentTarget)
              const payload: Record<string, unknown> = {}
              fd.forEach((value, key) => {
                payload[key] = typeof value === "string" ? value : String(value)
              })
              void dataBag.runAction(formAction, payload)
            }}
          >
            {children.map((child) => (
              <PortalBlockRenderer
                key={child.id}
                block={child}
                embeds={embeds}
                t={t}
                hiddenBlockTypes={hiddenBlockTypes}
                renderModule={renderModule}
                breakpoint={breakpoint}
                components={components}
              />
            ))}
          </form>
        </BlockShell>
      )
    }
    case "input": {
      const name = typeof props.name === "string" && props.name.trim() ? props.name : "field"
      const inputType =
        props.inputType === "datetime"
        || props.inputType === "select"
        || props.inputType === "hidden"
        || props.inputType === "textarea"
          ? props.inputType
          : "text"
      const label =
        typeof props.i18nLabelKey === "string" && t
          ? t(props.i18nLabelKey)
          : String(props.label ?? "")
      const placeholder = typeof props.placeholder === "string" ? props.placeholder : undefined
      const required = props.required === true
      const options = Array.isArray(props.options) ? props.options : []
      if (inputType === "hidden") {
        return <input type="hidden" name={name} defaultValue={placeholder ?? ""} />
      }
      return (
        <BlockShell block={block} style={style} className="portal-input">
          {label ? (
            <label className="portal-input__label" htmlFor={`portal-input-${block.id}`}>
              {label}
              {required ? " *" : ""}
            </label>
          ) : null}
          {inputType === "select" ? (
            <select
              id={`portal-input-${block.id}`}
              className="portal-input__control"
              name={name}
              required={required}
              defaultValue=""
            >
              <option value="" disabled>
                {placeholder || "—"}
              </option>
              {options.map((opt) => {
                const row = opt && typeof opt === "object" && !Array.isArray(opt)
                  ? (opt as Record<string, unknown>)
                  : null
                if (!row) return null
                return (
                  <option key={String(row.value)} value={String(row.value ?? "")}>
                    {String(row.label ?? row.value ?? "")}
                  </option>
                )
              })}
            </select>
          ) : inputType === "textarea" ? (
            <textarea
              id={`portal-input-${block.id}`}
              className="portal-input__control"
              name={name}
              required={required}
              placeholder={placeholder}
              rows={3}
            />
          ) : (
            <input
              id={`portal-input-${block.id}`}
              className="portal-input__control"
              name={name}
              type={inputType === "datetime" ? "datetime-local" : "text"}
              required={required}
              placeholder={placeholder}
            />
          )}
        </BlockShell>
      )
    }
    case "action": {
      const label =
        typeof props.i18nKey === "string" && t ? t(props.i18nKey) : String(props.label ?? "Submit")
      const action = typeof props.action === "string" ? props.action : "navigate"
      const variant =
        props.variant === "outline" || props.variant === "ghost" ? props.variant : "solid"
      const paths = Array.isArray(props.payloadFromItem)
        ? props.payloadFromItem.filter((p): p is string => typeof p === "string")
        : []
      const navigateHref =
        typeof props.url === "string"
          ? props.url
          : typeof item?.href === "string"
            ? item.href
            : null
      return (
        <BlockShell block={block} style={style}>
          <Button
            type={action === "navigate" ? "button" : "submit"}
            variant={variant === "outline" ? "outline" : variant === "ghost" ? "ghost" : "default"}
            loading={Boolean(dataBag?.actionPending)}
            render={
              action === "navigate" && navigateHref
                ? <a href={navigateHref} />
                : undefined
            }
            onClick={
              action === "navigate"
                ? undefined
                : (event) => {
                    if (!dataBag?.runAction) return
                    // Form submit handles register / schedule_propose; collection CTAs run here.
                    const form = (event.currentTarget as HTMLElement).closest("form")
                    if (form && (action === "register_player" || action === "register_team" || action === "register_free_agent" || action === "register_staff" || action === "schedule_propose")) {
                      return
                    }
                    event.preventDefault()
                    const payload: Record<string, unknown> = {}
                    for (const path of paths) {
                      const value = item ? readPortalPath(item, path) : undefined
                      if (path === "id") {
                        payload.id = value
                        payload.lobby_id = value
                      } else {
                        payload[path] = value
                      }
                    }
                    if (typeof props.url === "string") payload.url = props.url
                    void dataBag.runAction(action, payload)
                  }
            }
          >
            {label}
          </Button>
        </BlockShell>
      )
    }
    case "bracket": {
      const rendered = renderModule?.({
        block: { ...block, type: "module_brackets" },
        embeds,
        t,
      })
      return (
        <BlockShell block={block} style={style} className="portal-bracket">
          {rendered ?? (
            <p className="portal-embed__empty">
              {typeof props.emptyText === "string" && props.emptyText.trim()
                ? props.emptyText
                : t
                  ? t("dashboard:portal.defaults.moduleUnavailable")
                  : "Bracket unavailable."}
            </p>
          )}
        </BlockShell>
      )
    }
    case "embed_roster":
      return (
        <EmbedList
          block={block}
          style={style}
          title="Roster"
          titleKey="dashboard:portal.defaults.roster"
          empty="No roster entries yet."
          emptyKey="dashboard:portal.defaults.rosterEmpty"
          items={filterByDivision(embeds?.roster, props.division_id)
            .slice(0, typeof props.limit === "number" ? props.limit : 50)
            .map((row) => row.label)}
          t={t}
        />
      )
    case "embed_schedule":
      return (
        <EmbedList
          block={block}
          style={style}
          title="Schedule"
          titleKey="dashboard:portal.defaults.schedule"
          empty="No scheduled matches yet."
          emptyKey="dashboard:portal.defaults.scheduleEmpty"
          rows={filterByDivision(embeds?.schedule, props.division_id)
            .slice(0, typeof props.limit === "number" ? props.limit : 50)
            .map((row) => {
              const parts = [row.label]
              if (row.when) parts.push(row.when)
              if (row.meta) parts.push(row.meta)
              return {
                key: row.id,
                label: parts.join(" · "),
                href: row.href,
                status: row.status,
                kind: row.kind,
              }
            })}
          t={t}
        />
      )
    case "embed_standings":
      return (
        <EmbedList
          block={block}
          style={style}
          title="Standings"
          titleKey="dashboard:portal.defaults.standings"
          empty="No standings yet."
          emptyKey="dashboard:portal.defaults.standingsEmpty"
          rows={filterByDivision(embeds?.standings, props.division_id)
            .slice(0, typeof props.limit === "number" ? props.limit : 50)
            .map((row) => ({
              key: row.id,
              label: row.value ? `${row.label} — ${row.value}` : row.label,
              href: row.href,
            }))}
          t={t}
        />
      )
    case "embed_mappool": {
      const pools = filterByDivision(embeds?.mappools, props.division_id).filter((pool) =>
        props.mappool_id ? pool.id === String(props.mappool_id) : true,
      )
      const limit = typeof props.limit === "number" ? props.limit : 12
      return (
        <BlockShell block={block} style={style} className="portal-embed portal-embed--mappool">
          <h3 className="portal-embed__title">
            {t ? t("dashboard:portal.defaults.mappools") : "Mappools"}
          </h3>
          {!pools.length ? (
            <p className="portal-embed__empty">
              {t ? t("dashboard:portal.defaults.mappoolsEmpty") : "No mappools published yet."}
            </p>
          ) : (
            <div className="portal-embed__mappool-grid">
              {pools.slice(0, limit).map((pool) => (
                <article key={pool.id} className="portal-embed__mappool-card">
                  {pool.coverUrl ? (
                    <img className="portal-embed__mappool-cover" src={pool.coverUrl} alt="" />
                  ) : (
                    <div className="portal-embed__mappool-cover portal-embed__mappool-cover--empty" />
                  )}
                  <h4 className="portal-embed__mappool-name">{pool.label}</h4>
                  <div className="portal-embed__mappool-meta">
                    {pool.roundLabel ? (
                      <span className="portal-embed__chip">{pool.roundLabel}</span>
                    ) : null}
                    {pool.status ? (
                      <span className="portal-embed__chip portal-embed__chip--status">
                        {pool.status}
                      </span>
                    ) : null}
                    {pool.starRatingMin || pool.starRatingMax ? (
                      <span className="portal-embed__chip portal-embed__chip--stars">
                        ★{" "}
                        {pool.starRatingMin && pool.starRatingMax && pool.starRatingMin !== pool.starRatingMax
                          ? `${pool.starRatingMin}–${pool.starRatingMax}`
                          : (pool.starRatingMin ?? pool.starRatingMax)}
                      </span>
                    ) : null}
                  </div>
                  {pool.maps?.length ? (
                    <ul className="portal-embed__mappool-maps">
                      {pool.maps.slice(0, limit).map((map) => (
                        <li key={map.id}>
                          <span className="portal-embed__mappool-slot">{map.slot}</span>
                          <span>{map.title}</span>
                          {map.starRating ? <span>★ {map.starRating}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </BlockShell>
      )
    }
    default: {
      if (!String(block.type).startsWith("module_")) return null
      const rendered = renderModule?.({ block, embeds, t })
      if (rendered == null) {
        return (
          <BlockShell block={block} style={style} className="portal-module portal-module--empty">
            <p className="portal-embed__empty">
              {t ? t("dashboard:portal.defaults.moduleUnavailable") : "Module unavailable."}
            </p>
          </BlockShell>
        )
      }
      return (
        <BlockShell block={block} style={style} className={`portal-module portal-module--${block.type}`}>
          {rendered}
        </BlockShell>
      )
    }
  }
}

function EmbedList({
  block,
  style,
  title,
  titleKey,
  empty,
  emptyKey,
  items,
  rows,
  t,
}: {
  block?: PortalBlockDto
  style: CSSProperties
  title: string
  titleKey?: string
  empty: string
  emptyKey?: string
  items?: string[]
  rows?: Array<{
    key: string
    label: string
    href?: string
    status?: string
    kind?: "round" | "match"
  }>
  t?: PortalTranslate
}) {
  const list: Array<{
    key: string
    label: string
    href?: string
    status?: string
    kind?: "round" | "match"
  }> =
    rows ??
    items?.map((label, index) => ({ key: `${label}-${index}`, label })) ??
    []
  return (
    <BlockShell block={block} style={style} className="portal-embed">
      <h3 className="portal-embed__title">{titleKey && t ? t(titleKey) : title}</h3>
      {list.length === 0 ? (
        <p className="portal-embed__empty">{emptyKey && t ? t(emptyKey) : empty}</p>
      ) : (
        <ul className="portal-embed__list">
          {list.map((row) => (
            <li key={row.key} className="portal-embed__row">
              <div className="portal-embed__row-main">
                {row.href ? (
                  <a className="portal-embed__link" href={row.href}>
                    {row.label}
                  </a>
                ) : (
                  <span>{row.label}</span>
                )}
              </div>
              <div className="portal-embed__row-meta">
                {row.kind === "round" ? (
                  <span className="portal-embed__chip">
                    {t ? t("dashboard:portal.defaults.rounds") : "Round"}
                  </span>
                ) : null}
                {row.status ? (
                  <span
                    className={[
                      "portal-embed__chip",
                      "portal-embed__chip--status",
                      row.status === "active" ? "is-active" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {row.status === "active" && t
                      ? t("dashboard:portal.defaults.roundActive")
                      : row.status}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </BlockShell>
  )
}

export function PortalPageRenderer({
  page,
  embeds,
  hiddenBlockTypes = [],
  t,
  renderModule,
  breakpoint = "desktop",
  components,
}: {
  page: PortalPageDto
  embeds?: EmbedData
  /** Block types whose module is disabled (embeds of hidden modules). */
  hiddenBlockTypes?: string[]
  t?: PortalTranslate
  renderModule?: (ctx: PortalModuleRenderContext) => ReactNode
  breakpoint?: PortalBreakpoint
  components?: EditionPortalDto["components"]
}) {
  return (
    <article className="portal-page" data-portal-page={page.slug} data-portal-breakpoint={breakpoint}>
      {page.blocks.map((block) => (
        <PortalBlockRenderer
          key={block.id}
          block={block}
          embeds={embeds}
          hiddenBlockTypes={hiddenBlockTypes}
          t={t}
          renderModule={renderModule}
          breakpoint={breakpoint}
          components={components}
        />
      ))}
    </article>
  )
}
