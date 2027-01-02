"use client"

import { IconEye, IconEyeOff } from "@tabler/icons-react"
import { useState, type ComponentProps } from "react"
import { useUiLabels } from "../lib/ui-labels"
import { IconButton } from "./button"
import { Input } from "./input"

export type PasswordInputProps = Omit<ComponentProps<typeof Input>, "type"> & {
  /** Name of the reveal button; defaults to the kit's label. */
  toggleLabel?: string
}

/** Password field with the reveal button inside it. */
export function PasswordInput({ toggleLabel, ...props }: PasswordInputProps) {
  const labels = useUiLabels()
  const [shown, setShown] = useState(false)
  return (
    <div className="password-input">
      <Input {...props} type={shown ? "text" : "password"} />
      <IconButton
        type="button"
        variant="ghost"
        className="password-input__toggle"
        aria-label={toggleLabel ?? labels.showPassword}
        aria-pressed={shown}
        onClick={() => setShown((value) => !value)}
      >
        {shown ? <IconEyeOff aria-hidden /> : <IconEye aria-hidden />}
      </IconButton>
    </div>
  )
}
