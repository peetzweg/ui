"use client"

import * as React from "react"

import { Glass } from "@/registry/new-york/ui/glass"
import { cn } from "@/lib/utils"

/**
 * GlassSlider — a slider whose handle is a [Glass](./glass) lens refracting the
 * track and its filled portion. A preset over the Glass primitive: it bakes in
 * track geometry, the fill, and a glass handle that magnifies whatever it sits
 * over. Controlled (`value` + `onValueChange`) or uncontrolled
 * (`defaultValue`); drag the handle/track or use the arrow keys.
 */
export interface GlassSliderProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    "onChange" | "defaultValue"
  > {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  min?: number
  max?: number
  step?: number
  /** Track width in px. */
  width?: number
  /** Track height in px (the handle matches it). */
  height?: number
  disabled?: boolean
  /** Track classes (the unfilled groove). */
  trackClassName?: string
  /** Filled-portion classes. */
  fillClassName?: string
}

export const GlassSlider = React.forwardRef<HTMLDivElement, GlassSliderProps>(
  function GlassSlider(
    {
      value: valueProp,
      defaultValue = 50,
      onValueChange,
      min = 0,
      max = 100,
      step = 1,
      width = 280,
      height = 26,
      disabled = false,
      trackClassName,
      fillClassName,
      className,
      ...props
    },
    ref,
  ) {
    const isControlled = valueProp !== undefined
    const [internal, setInternal] = React.useState(defaultValue)
    const value = clampVal(isControlled ? (valueProp as number) : internal, min, max)

    const handleW = Math.round(height * 1.9)
    const handleHalf = handleW / 2
    const trackRef = React.useRef<HTMLDivElement | null>(null)
    const draggingRef = React.useRef(false)

    const frac = (value - min) / (max - min || 1)
    const xMin = handleHalf / width
    const xMax = 1 - handleHalf / width
    const x = xMin + frac * (xMax - xMin)

    const commit = (next: number) => {
      const snapped = clampVal(Math.round(next / step) * step, min, max)
      if (!isControlled) setInternal(snapped)
      onValueChange?.(snapped)
    }

    const fromClientX = (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect) return value
      const px = Math.max(handleHalf, Math.min(rect.width - handleHalf, clientX - rect.left))
      const f = (px - handleHalf) / (rect.width - 2 * handleHalf || 1)
      return min + f * (max - min)
    }

    const onPointerDown = (e: React.PointerEvent) => {
      if (disabled) return
      draggingRef.current = true
      ;(e.target as Element).setPointerCapture?.(e.pointerId)
      commit(fromClientX(e.clientX))
    }
    const onPointerMove = (e: React.PointerEvent) => {
      if (!draggingRef.current) return
      commit(fromClientX(e.clientX))
    }
    const onKeyDown = (e: React.KeyboardEvent) => {
      if (disabled) return
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
        e.preventDefault()
        commit(value - step)
      } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
        e.preventDefault()
        commit(value + step)
      }
    }

    return (
      <div
        ref={ref}
        role="slider"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={onKeyDown}
        className={cn(
          "relative inline-block touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          disabled && "opacity-50",
          className,
        )}
        style={{ width, height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (draggingRef.current = false)}
        {...props}
      >
        <Glass
          width={handleW}
          height={height}
          radius="auto"
          x={x}
          y={0.5}
          strength={0.06}
          chromaticAberration={0.15}
          curvature={0.2}
          depth={3}
          glow={0.3}
          edgeHighlight={0.5}
          specular={1}
          quality={256}
          className="block !h-full !w-full"
          filteredClassName="h-full w-full"
        >
          <div
            ref={trackRef}
            className={cn(
              "relative h-full overflow-hidden rounded-full bg-muted",
              trackClassName,
            )}
            style={{ width }}
          >
            <div
              className={cn("absolute inset-y-0 left-0 rounded-full bg-primary", fillClassName)}
              style={{ width: `${frac * 100}%` }}
            />
          </div>
        </Glass>
        {/* Handle chrome: a ring grounding the lens as a physical knob. */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 rounded-full shadow-sm ring-1 ring-white/40"
          style={{
            width: handleW,
            height,
            left: x * width - handleHalf,
            transform: "translateY(-50%)",
          }}
        />
      </div>
    )
  },
)

function clampVal(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}
