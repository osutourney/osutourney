"use client"

import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cn, type ClassValue } from "../lib/cn"

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbLabel,
  thumbValueText,
  ...props
}: SliderPrimitive.Root.Props & {
  /** Accessible name of the handle; needed when no visible label names the slider. */
  thumbLabel?: string
  /** Value as it is read out loud ("0:12", "50%"). */
  thumbValueText?: string
}) {
  const fallback = Array.isArray(defaultValue) ? defaultValue : [min, max]
  const _values = Array.isArray(value) ? value : fallback

  return (
    <SliderPrimitive.Root
      className={cn("slider", className as ClassValue)}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="slider__control">
        <SliderPrimitive.Track data-slot="slider-track" className="slider__track">
          <SliderPrimitive.Indicator data-slot="slider-range" className="slider__range" />
        </SliderPrimitive.Track>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            className="slider__thumb"
            aria-label={thumbLabel}
            getAriaValueText={thumbValueText == null ? undefined : () => thumbValueText}
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
