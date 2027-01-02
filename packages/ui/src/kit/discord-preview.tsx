"use client"

import { Fragment, type ReactNode } from "react"

export type DiscordPreviewMessage = {
  content?: string
  embeds: ReadonlyArray<{
    color: number
    title?: string
    url?: string
    description?: string
    author?: { name: string; icon_url?: string }
    footer?: { text: string }
    fields?: ReadonlyArray<{ name: string; value: string; inline?: boolean }>
    thumbnail?: { url: string }
    image?: { url: string }
    timestamp?: string
  }>
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(<?https?:\/\/[^\s)>]+>?\)|<t:\d+(?::[a-zA-Z])?>)/g

function relative(date: Date, locale?: string) {
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const [unit, size] = ([["day", 86_400], ["hour", 3600], ["minute", 60]] as const)
    .find(([, length]) => Math.abs(seconds) >= length) ?? (["second", 1] as const)
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(Math.round(seconds / size), unit)
}

/** The Markdown Discord draws that the bot's templates use. Never HTML. */
function inline(text: string, locale?: string): ReactNode {
  return text.split(INLINE).map((part, index) => {
    if (part.startsWith("**")) return <strong key={index}>{inline(part.slice(2, -2), locale)}</strong>
    if (part.startsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>
    const time = /^<t:(\d+)(?::(\w))?>$/.exec(part)
    if (time) {
      const date = new Date(Number(time[1]) * 1000)
      return (
        <span key={index} className="discord-preview__time">
          {time[2] === "R" ? relative(date, locale) : date.toLocaleString(locale, { dateStyle: "long", timeStyle: "short" })}
        </span>
      )
    }
    const link = /^\[([^\]]+)\]\(<?([^\s)>]+)>?\)$/.exec(part)
    if (link) return <a key={index} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>
    return <Fragment key={index}>{part.replace(/\\(.)/g, "$1")}</Fragment>
  })
}

function Markdown({ text, locale }: { text: string; locale?: string }) {
  return (
    <>
      {text.split(/```\n?/).map((block, index) => {
        if (index % 2) return <pre key={index}>{block.replace(/\n$/, "")}</pre>
        return block.split("\n").filter((line, at, all) => line || (at > 0 && at < all.length - 1)).map((line, at) => {
          if (line.startsWith("### ")) return <h4 key={`${index}.${at}`}>{inline(line.slice(4), locale)}</h4>
          if (line.startsWith("-# ")) return <small key={`${index}.${at}`}>{inline(line.slice(3), locale)}</small>
          return <div key={`${index}.${at}`}>{line ? inline(line, locale) : "\u00a0"}</div>
        })
      })}
    </>
  )
}

const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`

/** A message about as Discord shows it: text above, then each embed with its colour bar. */
export function DiscordPreview({ message, locale, label }: { message: DiscordPreviewMessage; locale?: string; label: string }) {
  return (
    <div className="discord-preview" role="group" aria-label={label}>
      {message.content ? <div><Markdown text={message.content} locale={locale} /></div> : null}
      {message.embeds.map((embed, index) => (
        <div key={index} className="discord-preview__embed" style={{ borderInlineStartColor: hex(embed.color) }}>
          {embed.thumbnail ? <img className="discord-preview__thumb" src={embed.thumbnail.url} alt="" /> : null}
          {embed.author ? (
            <div className="discord-preview__author">
              {embed.author.icon_url ? <img src={embed.author.icon_url} alt="" /> : null}
              <strong>{embed.author.name}</strong>
            </div>
          ) : null}
          {embed.title ? (
            <strong className="discord-preview__title">
              {embed.url ? <a href={embed.url} target="_blank" rel="noreferrer">{embed.title}</a> : embed.title}
            </strong>
          ) : null}
          {embed.description ? <div><Markdown text={embed.description} locale={locale} /></div> : null}
          {embed.fields?.length ? (
            <div className="discord-preview__fields">
              {embed.fields.map((field, at) => (
                <div key={at} className={field.inline ? undefined : "discord-preview__wide"}>
                  <strong>{field.name}</strong>
                  <Markdown text={field.value} locale={locale} />
                </div>
              ))}
            </div>
          ) : null}
          {embed.image ? <img className="discord-preview__image" src={embed.image.url} alt="" /> : null}
          {embed.footer || embed.timestamp ? (
            <small>
              {[embed.footer?.text, embed.timestamp ? new Date(embed.timestamp).toLocaleString(locale) : ""]
                .filter(Boolean).join(" · ")}
            </small>
          ) : null}
        </div>
      ))}
    </div>
  )
}
