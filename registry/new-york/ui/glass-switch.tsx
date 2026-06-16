"use client"

import * as React from "react"
import { useMotionValueEvent, useSpring } from "motion/react"

import { Glass } from "@/registry/new-york/ui/glass"
import { cn } from "@/lib/utils"

/**
 * GlassSwitch — a toggle whose thumb is a [Glass](./glass) lens refracting the
 * track beneath it. A preset over the Glass primitive: it bakes in switch
 * geometry, the on/off track colors and a spring-animated thumb, and forwards
 * refraction tuning props. Controlled (`checked` + `onCheckedChange`) or
 * uncontrolled (`defaultChecked`).
 *
 * The lens carries the rim highlight and refraction; the track color shows
 * through it, magnified. Style the track with `trackClassName` /
 * `checkedTrackClassName`.
 */
export interface GlassSwitchProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "onChange" | "value"
  > {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  /** Track width in px (height and thumb scale from it). */
  width?: number
  /** Track height in px. */
  height?: number
  /** Track classes when off. */
  trackClassName?: string
  /** Track classes when on. */
  checkedTrackClassName?: string
  /** Refraction strength (fraction of the thumb box). */
  strength?: number
  /** Chromatic aberration at the thumb rim. */
  chromaticAberration?: number
  /** Dome curvature of the thumb, 0–1. */
  curvature?: number
}

export const GlassSwitch = React.forwardRef<HTMLButtonElement, GlassSwitchProps>(
  function GlassSwitch(
    {
      checked: checkedProp,
      defaultChecked = false,
      onCheckedChange,
      disabled,
      width = 88,
      height = 52,
      trackClassName,
      checkedTrackClassName,
      strength = 0.2,
      chromaticAberration = 0.6,
      curvature = 0.5,
      className,
      ...props
    },
    ref,
  ) {
    const isControlled = checkedProp !== undefined
    const [internal, setInternal] = React.useState(defaultChecked)
    const checked = isControlled ? !!checkedProp : internal

    const pad = 4
    const thumb = height - pad * 2
    const r = thumb / 2
    const offX = (pad + r) / width
    const onX = (width - pad - r) / width

    // Spring the lens position; re-render on each tick so Glass sees the value.
    const target = checked ? onX : offX
    const spring = useSpring(target, { stiffness: 500, damping: 40 })
    const [x, setX] = React.useState(target)
    useMotionValueEvent(spring, "change", (v) => setX(v))
    React.useEffect(() => {
      spring.set(target)
    }, [spring, target])

    const toggle = () => {
      if (disabled) return
      const next = !checked
      if (!isControlled) setInternal(next)
      onCheckedChange?.(next)
    }

    return (
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={toggle}
        className={cn(
          "relative inline-block rounded-full p-0 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]",
          disabled && "cursor-not-allowed opacity-50",
          className,
        )}
        style={{ width, height }}
        {...props}
      >
        <Glass
          width={thumb}
          height={thumb}
          radius="auto"
          x={x}
          y={0.5}
          strength={strength}
          chromaticAberration={chromaticAberration}
          curvature={curvature}
          depth={3}
          glow={0.4}
          edgeHighlight={0.6}
          specular={1.1}
          quality={256}
          className="block !h-full !w-full"
          filteredClassName="h-full w-full"
        >
          <span
            className={cn(
              "block h-full w-full rounded-full transition-colors duration-200",
              checked
                ? cn("bg-primary", checkedTrackClassName)
                : cn("bg-muted", trackClassName),
            )}
            style={{ width, height }}
          />
        </Glass>
        {/* Thumb chrome: a faint ring grounding the lens as a physical thumb. */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 rounded-full shadow-sm ring-1 ring-white/40"
          style={{
            width: thumb,
            height: thumb,
            left: x * width - r,
            transform: "translateY(-50%)",
          }}
        />
      </button>
    )
  },
)
