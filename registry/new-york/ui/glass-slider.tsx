"use client"

import * as React from "react"

import { Glass } from "@/registry/new-york/ui/glass"
import { cn } from "@/lib/utils"

/**
 * GlassSlider — an iOS-style slider: a thin track with an accent fill and a
 * round knob. A preset over [Glass](./glass): the knob is a near-clear glass
 * lens that gently refracts the track passing through it, with the white rim
 * and soft drop shadow of a native iOS thumb. Controlled (`value` +
 * `onValueChange`) or uncontrolled (`defaultValue`); drag the knob/track or use
 * the arrow keys.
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
  /** Knob diameter in px (the control's height). */
  knobSize?: number
  /** Track thickness in px. */
  trackHeight?: number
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
      width = 260,
      knobSize = 24,
      trackHeight = 8,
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

    const half = knobSize / 2
    const rootRef = React.useRef<HTMLDivElement | null>(null)
    const draggingRef = React.useRef(false)

    const frac = (value - min) / (max - min || 1)
    const xMin = half / width
    const xMax = 1 - half / width
    const x = xMin + frac * (xMax - xMin)

    const commit = (next: number) => {
      const snapped = clampVal(Math.round(next / step) * step, min, max)
      if (!isControlled) setInternal(snapped)
      onValueChange?.(snapped)
    }

    const fromClientX = (clientX: number) => {
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return value
      const px = Math.max(half, Math.min(rect.width - half, clientX - rect.left))
      const f = (px - half) / (rect.width - 2 * half || 1)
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
        ref={(node) => {
          rootRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) ref.current = node
        }}
        role="slider"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={onKeyDown}
        className={cn(
          "relative inline-flex items-center touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          disabled && "opacity-50",
          className,
        )}
        style={{ width, height: knobSize }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (draggingRef.current = false)}
        {...props}
      >
        {/* Track + fill (the part the knob refracts). */}
        <Glass
          width={knobSize}
          height={knobSize}
          radius="auto"
          x={x}
          y={0.5}
          strength={0.05}
          chromaticAberration={0.3}
          curvature={0.85}
          depth={6}
          glow={0.12}
          edgeHighlight={0.3}
          specular={1}
          quality={256}
          className="absolute inset-0 block !h-full !w-full"
          filteredClassName="flex h-full items-center"
        >
          <div
            className={cn(
              "relative w-full overflow-hidden rounded-full bg-muted",
              trackClassName,
            )}
            style={{ height: trackHeight, width }}
          >
            <div
              className={cn("absolute inset-y-0 left-0 rounded-full bg-primary", fillClassName)}
              style={{ width: `${frac * 100}%` }}
            />
          </div>
        </Glass>
        {/* Knob: an iOS white thumb (the glass refraction shows through it). */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 rounded-full bg-white/70 shadow-[0_1px_4px_rgba(0,0,0,0.35)] ring-1 ring-black/5 backdrop-blur-[1px] dark:bg-white/30 dark:ring-white/30"
          style={{
            width: knobSize,
            height: knobSize,
            left: x * width - half,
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
