"use client"

import * as React from "react"
import { useMotionValueEvent, useSpring } from "motion/react"

import { Glass } from "@/registry/new-york/ui/glass"
import { cn } from "@/lib/utils"

/**
 * GlassSwitch — an iOS-style toggle: a pill track (gray off, green on) and a
 * round white thumb that springs across it. A preset over [Glass](./glass):
 * the thumb is a near-clear glass lens that gently refracts the track, with the
 * white fill and soft shadow of a native iOS thumb. Controlled (`checked` +
 * `onCheckedChange`) or uncontrolled (`defaultChecked`).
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
}

export const GlassSwitch = React.forwardRef<HTMLButtonElement, GlassSwitchProps>(
  function GlassSwitch(
    {
      checked: checkedProp,
      defaultChecked = false,
      onCheckedChange,
      disabled,
      width = 84,
      height = 50,
      trackClassName,
      checkedTrackClassName,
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
    const thumb = height - pad * 2
    const r = thumb / 2
    const offX = (pad + r) / width
    const onX = (width - pad - r) / width

    const target = checked ? onX : offX
    const spring = useSpring(target, { stiffness: 520, damping: 34 })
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

    // The thumb widens slightly toward its travel edge while pressed (iOS feel).
    const pressW = thumb * (pressed ? 1.16 : 1)
    const anchorLeft = x * width - r
    const thumbLeft = checked ? anchorLeft - (pressW - thumb) : anchorLeft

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
        {/* Track (refracted by the thumb). */}
        <Glass
          width={thumb}
          height={thumb}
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
        {/* iOS white thumb (the glass refraction shows through it). */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 rounded-full bg-white/75 shadow-[0_2px_5px_rgba(0,0,0,0.25)] ring-1 ring-black/5 backdrop-blur-[1px] dark:bg-white/35 dark:ring-white/25"
          style={{
            width: pressW,
            height: thumb,
            left: thumbLeft,
            transform: "translateY(-50%)",
            transition: "width 0.18s ease, left 0.18s ease",
          }}
        />
      </button>
    )
  },
)
