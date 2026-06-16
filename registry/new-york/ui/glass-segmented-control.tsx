"use client"

import * as React from "react"
import { useMotionValueEvent, useSpring } from "motion/react"

import { Glass } from "@/registry/new-york/ui/glass"
import { cn } from "@/lib/utils"

export interface GlassSegmentedOption {
  value: string
  label: React.ReactNode
}

/**
 * GlassSegmentedControl — a tab bar whose selection indicator is a near-clear
 * [Glass](./glass) lens that slides to the active option and gently refracts
 * its label. A preset over the Glass primitive: it bakes in the pill track,
 * dim→bright label colors and a spring-animated glass selector. The refraction
 * is deliberately subtle (and deepens slightly while pressed), matching the
 * iOS liquid-glass feel. Controlled or uncontrolled.
 */
export interface GlassSegmentedControlProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    "onChange" | "defaultValue"
  > {
  options: GlassSegmentedOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  /** Inner width of each segment in px. */
  segmentWidth?: number
  /** Control height in px. */
  height?: number
}

const REST = { strength: 0.02, chroma: 0.25 }
const PRESS = { strength: 0.045, chroma: 0.6 }

export const GlassSegmentedControl = React.forwardRef<
  HTMLDivElement,
  GlassSegmentedControlProps
>(function GlassSegmentedControl(
  {
    options,
    value: valueProp,
    defaultValue,
    onValueChange,
    segmentWidth = 100,
    height = 52,
    className,
    ...props
  },
  ref,
) {
  const isControlled = valueProp !== undefined
  const [internal, setInternal] = React.useState(
    defaultValue ?? options[0]?.value,
  )
  const value = isControlled ? (valueProp as string) : internal
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  const n = options.length
  const pad = 6
  const totalWidth = n * segmentWidth + pad * 2
  const lensH = height - pad * 2
  const targetX = (pad + (activeIndex + 0.5) * segmentWidth) / totalWidth

  // Spring the selector position; re-render on tick so Glass sees the value.
  const spring = useSpring(targetX, { stiffness: 260, damping: 28 })
  const [x, setX] = React.useState(targetX)
  useMotionValueEvent(spring, "change", (v) => setX(v))
  React.useEffect(() => {
    spring.set(targetX)
  }, [spring, targetX])

  // Refraction deepens slightly while a control is held, then eases back.
  const [pressed, setPressed] = React.useState(false)
  const fx = pressed ? PRESS : REST

  const select = (v: string) => {
    if (!isControlled) setInternal(v)
    onValueChange?.(v)
  }

  return (
    <div
      ref={ref}
      role="tablist"
      className={cn("relative inline-block select-none", className)}
      style={{ width: totalWidth, height }}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      {...props}
    >
      <Glass
        width={segmentWidth}
        height={lensH}
        radius={lensH / 2}
        x={x}
        y={0.5}
        strength={fx.strength}
        chromaticAberration={fx.chroma}
        curvature={0.85}
        depth={7}
        glow={0.15}
        edgeHighlight={0.35}
        specular={1}
        quality={256}
        className="block !h-full !w-full"
        filteredClassName="h-full w-full"
      >
        <div
          className="flex h-full items-center rounded-full border border-border bg-foreground/[0.06]"
          style={{ width: totalWidth, padding: pad, gap: 0 }}
        >
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="tab"
              aria-selected={o.value === value}
              onClick={() => select(o.value)}
              className={cn(
                "z-10 h-full cursor-pointer rounded-full text-sm font-medium outline-none transition-colors duration-200",
                o.value === value
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground/80",
              )}
              style={{ width: segmentWidth }}
            >
              {o.label}
            </button>
          ))}
        </div>
      </Glass>
      {/* Selector chrome: a thin white ring + soft shadow, no fill (clear glass). */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 rounded-full shadow-[0_4px_14px_rgba(0,0,0,0.4)] ring-1 ring-white/20"
        style={{
          width: segmentWidth,
          height: lensH,
          left: x * totalWidth - segmentWidth / 2,
          transform: "translateY(-50%)",
        }}
      />
    </div>
  )
})
