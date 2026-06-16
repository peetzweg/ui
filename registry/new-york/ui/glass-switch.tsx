"use client"

import * as React from "react"
import { useMotionValueEvent, useSpring } from "motion/react"

import { Glass } from "@/registry/new-york/ui/glass"
import { cn } from "@/lib/utils"

/**
 * GlassSwitch — an iOS-style liquid-glass toggle. The thumb is a [Glass](./glass)
 * lens that refracts the track beneath it; the track shows through it,
 * magnified. A preset over the Glass primitive: it bakes in switch geometry,
 * the on/off track colors (iOS green when on), a springy slide, a press-grow
 * and a velocity "squish", and forwards refraction tuning.
 *
 * Controlled (`checked` + `onCheckedChange`) or uncontrolled (`defaultChecked`).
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
  /** Track classes when off (overrides the default neutral fill). */
  trackClassName?: string
  /** Track classes when on (overrides the default iOS green). */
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
      width = 92,
      height = 56,
      trackClassName,
      checkedTrackClassName,
      strength = 0.22,
      chromaticAberration = 0.8,
      curvature = 0.32,
      className,
      ...props
    },
    ref,
  ) {
    const isControlled = checkedProp !== undefined
    const [internal, setInternal] = React.useState(defaultChecked)
    const checked = isControlled ? !!checkedProp : internal
    const [pressed, setPressed] = React.useState(false)

    const pad = 3
    const baseThumb = height - pad * 2
    const r = baseThumb / 2
    const offX = (pad + r) / width
    const onX = (width - pad - r) / width
    const thumb = baseThumb * (pressed ? 1.1 : 1)

    // Spring the lens position; track velocity to drive a subtle squish.
    const target = checked ? onX : offX
    const spring = useSpring(target, { stiffness: 700, damping: 36 })
    const [x, setX] = React.useState(target)
    const [stretch, setStretch] = React.useState(1)
    useMotionValueEvent(spring, "change", (v) => {
      setX(v)
      const vel = Math.abs(spring.getVelocity())
      setStretch(Math.min(1.18, 1 + vel * 0.06))
    })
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
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        className={cn(
          "relative inline-block rounded-full p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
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
          depth={4}
          glow={0.5}
          edgeHighlight={0.7}
          specular={1.2}
          quality={256}
          className="block !h-full !w-full"
          filteredClassName="h-full w-full"
        >
          <span
            className={cn(
              "block h-full w-full rounded-full transition-colors duration-300",
              checked
                ? cn("bg-[#34C759]", checkedTrackClassName)
                : cn("bg-black/15 dark:bg-white/20", trackClassName),
            )}
            style={{ width, height }}
          />
        </Glass>
        {/* Thumb chrome: bright rim + drop shadow + top highlight, squished by
            travel velocity — grounds the lens as a physical glass thumb. */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 rounded-full bg-white/5 shadow-[0_2px_6px_rgba(0,0,0,0.22),inset_0_1px_1px_rgba(255,255,255,0.55)] ring-1 ring-white/45"
          style={{
            width: thumb,
            height: thumb,
            left: x * width - thumb / 2,
            transform: `translateY(-50%) scaleX(${stretch}) scaleY(${2 - stretch})`,
            transition: "width 0.18s, height 0.18s",
          }}
        />
      </button>
    )
  },
)
