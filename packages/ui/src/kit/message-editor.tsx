"use client"

import type { MessageTemplate } from "@osutourney/contracts/message-templates"
import { IconChevronDown, IconPlus, IconTrash } from "@tabler/icons-react"
import { useRef, type ReactNode } from "react"
import { Button, IconButton } from "../components/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../components/collapsible"
import { HexColorField } from "../components/hex-color-field"
import { Input } from "../components/input"
import { Segmented } from "../components/segmented"
import { Switch } from "../components/switch"
import { Textarea } from "../components/textarea"

const TEXT_KEYS = [
  "content", "title", "description", "footer", "url", "author", "authorIcon", "thumbnail", "image",
  "redEmoji", "blueEmoji",
] as const
type TextKey = (typeof TEXT_KEYS)[number]

export type MessageEditorLabels = Record<TextKey, string> & {
  enabled: string
  color: string
  colorEdition: string
  colorWinner: string
  colorCustom: string
  fields: string
  fieldName: string
  fieldValue: string
  fieldInline: string
  addField: string
  removeField: string
  timestamp: string
  advanced: string
  placeholders: string
  /** With `{names}`. */
  unknown: string
  preview: string
}

export type MessageEditorProps = {
  /** The whole template: the built-in one with the changes on top. */
  template: MessageTemplate
  onChange: (patch: MessageTemplate) => void
  placeholders: readonly string[]
  labels: MessageEditorLabels
  /** Match results can take the winner's colour and team emojis. */
  results?: boolean
  preview: ReactNode
}

const LONG: ReadonlySet<TextKey> = new Set(["content", "description"])
const TOKEN = /\{\{\s*(\w+)\s*\}\}/g

/** A small embed builder: text parts with `{{placeholders}}`, colour, fields and a live preview. */
export function MessageTemplateEditor({
  template, onChange, placeholders, labels, results, preview,
}: MessageEditorProps) {
  /** Where a clicked placeholder goes: the last text box that had the caret. */
  const target = useRef<{ value: string; at: number; write: (next: string) => void } | null>(null)
  const known = new Set(placeholders)

  function track(element: HTMLInputElement | HTMLTextAreaElement, write: (next: string) => void) {
    target.current = { value: element.value, at: element.selectionStart ?? element.value.length, write }
  }

  function insert(name: string) {
    const box = target.current
    if (!box) return
    const token = `{{${name}}}`
    const next = `${box.value.slice(0, box.at)}${token}${box.value.slice(box.at)}`
    box.write(next)
    target.current = { ...box, value: next, at: box.at + token.length }
  }

  function box(value: string, write: (next: string) => void, long: boolean, label: string) {
    const unknown = [...value.matchAll(TOKEN)].map((match) => match[1]!).filter((name) => !known.has(name))
    const props = {
      value,
      "aria-label": label,
      onChange: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => {
        write(event.currentTarget.value)
        track(event.currentTarget, write)
      },
      onSelect: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => track(event.currentTarget, write),
    }
    return (
      <>
        {long ? <Textarea {...props} minRows={3} maxRows={12} /> : <Input {...props} />}
        {unknown.length ? (
          <p className="message-editor__warning" role="alert">{labels.unknown.replace("{names}", unknown.join(", "))}</p>
        ) : null}
      </>
    )
  }

  const part = (key: TextKey) => (
    <label key={key} className="message-editor__field">
      <span>{labels[key]}</span>
      {box(template[key] ?? "", (next) => onChange({ [key]: next }), LONG.has(key), labels[key])}
    </label>
  )

  const color = template.color ?? "edition"
  const custom = color.startsWith("#")
  const fields = template.fields ?? []
  const setField = (index: number, patch: Partial<(typeof fields)[number]>) =>
    onChange({ fields: fields.map((field, at) => (at === index ? { ...field, ...patch } : field)) })

  return (
    <div className="message-editor">
      <div className="message-editor__form">
        <label className="message-editor__row">
          <Switch checked={template.enabled !== false} onCheckedChange={(enabled) => onChange({ enabled })} />
          <span>{labels.enabled}</span>
        </label>
        <div className="message-editor__row">
          <span>{labels.color}</span>
          <Segmented
            aria-label={labels.color}
            value={custom ? "custom" : color}
            onValueChange={(next) => onChange({ color: next === "custom" ? "#7cc4ff" : next })}
            options={[
              { value: "edition", label: labels.colorEdition },
              ...(results ? [{ value: "winner", label: labels.colorWinner }] : []),
              { value: "custom", label: labels.colorCustom },
            ]}
          />
          {custom ? <HexColorField value={color} aria-label={labels.color} onChange={(next) => onChange({ color: next })} /> : null}
        </div>
        <div className="message-editor__tokens" role="group" aria-label={labels.placeholders}>
          {placeholders.map((name) => (
            <Button key={name} size="sm" variant="outline" onClick={() => insert(name)}>{`{{${name}}}`}</Button>
          ))}
        </div>
        {(["content", "title", "description"] as const).map(part)}
        <div className="message-editor__field">
          <span>{labels.fields}</span>
          {fields.map((field, index) => (
            <div key={index} className="message-editor__entry">
              {box(field.name, (name) => setField(index, { name }), false, labels.fieldName)}
              {box(field.value, (value) => setField(index, { value }), true, labels.fieldValue)}
              <div className="message-editor__row">
                <label className="message-editor__row">
                  <Switch checked={field.inline === true} onCheckedChange={(inline) => setField(index, { inline })} />
                  <span>{labels.fieldInline}</span>
                </label>
                <IconButton
                  aria-label={labels.removeField}
                  title={labels.removeField}
                  onClick={() => onChange({ fields: fields.filter((_, at) => at !== index) })}
                >
                  <IconTrash size={16} />
                </IconButton>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" disabled={fields.length >= 25} onClick={() => onChange({ fields: [...fields, { name: "", value: "" }] })}>
            <IconPlus size={14} /> {labels.addField}
          </Button>
        </div>
        {part("footer")}
        <Collapsible>
          <CollapsibleTrigger className="message-editor__more">
            <IconChevronDown size={14} /> {labels.advanced}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="message-editor__form">
              {(["url", "thumbnail", "image", "author", "authorIcon"] as const).map(part)}
              {results ? (["redEmoji", "blueEmoji"] as const).map(part) : null}
              <label className="message-editor__row">
                <Switch checked={template.timestamp === true} onCheckedChange={(timestamp) => onChange({ timestamp })} />
                <span>{labels.timestamp}</span>
              </label>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
      <figure className="message-editor__preview">
        <figcaption>{labels.preview}</figcaption>
        {preview}
      </figure>
    </div>
  )
}
