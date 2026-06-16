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
 * GlassSegmentedControl — a tab bar whose selection indicator is a
 * [Glass](./glass) lens that slides to the active option, refracting its
 * label. A preset over the Glass primitive: it bakes in the segmented-row
 * layout and a spring-animated glass selector. Controlled (`value` +
 * `onValueChange`) or uncontrolled (`defaultValue`).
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
  /** Width of each segment in px. */
  segmentWidth?: number
  /** Control height in px. */
  height?: number
}

export const GlassSegmentedControl = React.forwardRef<
  HTMLDivElement,
  GlassSegmentedControlProps
>(function GlassSegmentedControl(
  {
    options,
    value: valueProp,
    defaultValue,
    onValueChange,
    segmentWidth = 104,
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
  const totalWidth = segmentWidth * n
  const targetX = (activeIndex + 0.5) / n

  // Spring the selector position; re-render on tick so Glass sees the value.
  const spring = useSpring(targetX, { stiffness: 420, damping: 38 })
  const [x, setX] = React.useState(targetX)
  useMotionValueEvent(spring, "change", (v) => setX(v))
  React.useEffect(() => {
    spring.set(targetX)
  }, [spring, targetX])

  const select = (v: string) => {
    if (!isControlled) setInternal(v)
    onValueChange?.(v)
  }

  const inset = 4
  const lensW = segmentWidth - inset * 2
  const lensH = height - inset * 2

  return (
    <div
      ref={ref}
      role="tablist"
      className={cn(
        "relative inline-block rounded-full bg-muted/60",
        className,
      )}
      style={{ width: totalWidth, height }}
      {...props}
    >
      <Glass
        width={lensW}
        height={lensH}
        radius={lensH / 2}
        x={x}
        y={0.5}
        strength={0.13}
        chromaticAberration={0.65}
        curvature={0.16}
        depth={2.5}
        glow={0.4}
        edgeHighlight={0.5}
        specular={1.4}
        quality={256}
        className="block !h-full !w-full"
        filteredClassName="h-full w-full"
      >
        <div className="flex h-full" style={{ width: totalWidth }}>
          {options.map((o) => (
            <span
              key={o.value}
              className="flex h-full items-center justify-center text-sm font-semibold text-foreground"
              style={{ width: segmentWidth }}
            >
              {o.label}
            </span>
          ))}
        </div>
      </Glass>

      {/* Selector chrome (rounded ring) + clickable hit areas. */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 rounded-full shadow-sm ring-1 ring-white/40"
        style={{
          width: lensW,
          height: lensH,
          left: x * totalWidth - lensW / 2,
          transform: "translateY(-50%)",
        }}
      />
      <div className="absolute inset-0 flex">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={o.value === value}
            onClick={() => select(o.value)}
            className="h-full cursor-pointer outline-none"
            style={{ width: segmentWidth }}
          />
        ))}
      </div>
    </div>
  )
})
