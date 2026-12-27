"use client"

import { IconPhotoPlus, IconX } from "@tabler/icons-react"
import { useEffect, useId, useRef, useState } from "react"
import { cn } from "../lib/cn"

export type ImagePickerProps = {
  value: File | null
  onChange: (file: File | null) => void
  /** `square` for icons/avatars, `wide` for banners. */
  shape?: "square" | "wide"
  accept?: string
  disabled?: boolean
  id?: string
  labels: { choose: string; remove: string }
  className?: string
}

/**
 * Image file field that shows the picked image instead of the browser's file input.
 * Click the tile to choose; the corner button clears it.
 */
export function ImagePicker({
  value,
  onChange,
  shape = "square",
  accept = "image/png,image/jpeg,image/webp,image/gif",
  disabled,
  id,
  labels,
  className,
}: ImagePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const autoId = useId()
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    if (!value) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(value)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [value])

  return (
    <div className={cn("image-picker", `image-picker--${shape}`, className)}>
      <input
        ref={inputRef}
        id={id ?? autoId}
        type="file"
        accept={accept}
        hidden
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.files?.[0] ?? null)
          event.target.value = ""
        }}
      />
      <button
        type="button"
        className="image-picker__tile"
        disabled={disabled}
        aria-label={value ? `${labels.choose}: ${value.name}` : labels.choose}
        title={value?.name ?? labels.choose}
        onClick={() => inputRef.current?.click()}
        style={preview ? { backgroundImage: `url(${preview})` } : undefined}
      >
        {preview ? null : (
          <span className="image-picker__empty">
            <IconPhotoPlus size={22} aria-hidden />
            <span>{labels.choose}</span>
          </span>
        )}
      </button>
      {value && !disabled ? (
        <button
          type="button"
          className="image-picker__remove"
          aria-label={labels.remove}
          title={labels.remove}
          onClick={() => onChange(null)}
        >
          <IconX size={14} aria-hidden />
        </button>
      ) : null}
    </div>
  )
}
