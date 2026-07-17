"use client"

import * as React from "react"
import { motion, useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"

export interface SegmentedControlOption<T extends string = string> {
  /** Identity of the option — what `value` / `onValueChange` speak. */
  value: T
  /** Chip content. A render function receives the live `{ active }` state. */
  label: React.ReactNode | ((state: { active: boolean }) => React.ReactNode)
}

export interface SegmentedControlProps<T extends string = string>
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "defaultValue"> {
  /**
   * The chips, in order. When the set changes between renders the pill
   * morphs its width and surviving chips reflow via a layout animation
   * instead of the bar being replaced.
   */
  options: readonly SegmentedControlOption<T>[]
  /** Selected value (controlled). */
  value?: T
  /** Initial value (uncontrolled). Defaults to the first option. */
  defaultValue?: T
  /** Fires with the chip's value on click / hotkey. */
  onValueChange?: (value: T) => void
  /**
   * Number keys 1–9 jump to the Nth option (ignored while typing in
   * inputs). `"scoped"` (default) only responds while the control is
   * hovered or holds focus, so several instances can coexist; `"global"`
   * responds anywhere on the page — for a single app-level tab bar;
   * `"off"` disables the shortcuts.
   */
  hotkeys?: "scoped" | "global" | "off"
  /** Width (px) of the edge fade marking scrolled-away chips. */
  fadeWidth?: number
  /** Spring for the thumb slide and the pill's width morph. */
  spring?: { stiffness?: number; damping?: number; mass?: number }
}

const DEFAULT_SPRING = { stiffness: 500, damping: 40 }

/**
 * An iOS-style segmented tab bar: one long pill (thin border, fully
 * rounded) with a dark thumb that springs to the active chip. The thumb is
 * positioned in content coordinates (the active chip's offsetLeft/width),
 * so it's unaffected by horizontal scroll; when the chips overflow, the row
 * scrolls, the selected chip auto-centres, and a mask fades whichever edge
 * still hides chips. When the option set itself changes, the pill's width
 * morphs and the surviving chips reflow via a layout animation.
 *
 * The component owns the mechanics — thumb geometry, scroll, fades, morphs,
 * number-key hotkeys. You own chip content (`label`, optionally a render
 * function of `{ active }`) and the pill's look via `className` (add your
 * shadow, tint the thumb via the `primary` tokens). It doesn't position
 * itself: pin it `fixed` at the viewport bottom for the floating-tab-bar
 * feel, or drop it inline as a plain segmented control.
 */
function SegmentedControlInner<T extends string>(
  {
    options,
    value: valueProp,
    defaultValue,
    onValueChange,
    hotkeys = "scoped",
    fadeWidth = 40,
    spring,
    className,
    style,
    ...props
  }: SegmentedControlProps<T>,
  forwardedRef: React.ForwardedRef<HTMLDivElement>,
) {
  const reduce = useReducedMotion()

  const isControlled = valueProp !== undefined
  const [internalValue, setInternalValue] = React.useState<T | undefined>(
    () => defaultValue ?? options[0]?.value,
  )
  const value = isControlled ? valueProp : internalValue

  const select = React.useCallback(
    (next: T) => {
      if (!isControlled) setInternalValue(next)
      onValueChange?.(next)
    },
    [isControlled, onValueChange],
  )

  const pillRef = React.useRef<HTMLDivElement | null>(null)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const btnRefs = React.useRef<Map<T, HTMLButtonElement | null>>(new Map())
  const [thumb, setThumb] = React.useState<{
    left: number
    width: number
  } | null>(null)
  const [fades, setFades] = React.useState({ left: false, right: false })

  const setRefs = React.useCallback(
    (node: HTMLDivElement | null) => {
      pillRef.current = node
      if (typeof forwardedRef === "function") forwardedRef(node)
      else if (forwardedRef) forwardedRef.current = node
    },
    [forwardedRef],
  )

  // Changes whenever the option set changes — the re-measure/morph trigger,
  // since the options array itself is usually freshly allocated per render.
  const optionsKey = options.map((o) => o.value).join(",")

  const updateFades = React.useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    setFades({ left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 })
  }, [])

  const measureThumb = React.useCallback(() => {
    const btn = value !== undefined ? btnRefs.current.get(value) : undefined
    // No chip for the current value (e.g. the set narrowed away from it):
    // hide the thumb rather than leaving it parked on a stale position.
    setThumb(btn ? { left: btn.offsetLeft, width: btn.offsetWidth } : null)
  }, [value])

  // Re-place the thumb + centre the active chip when the selection or the
  // option set changes, and refresh the fades. Centre-scroll is a no-op
  // wherever nothing overflows. optionsKey is the re-measure trigger for
  // chip-set changes; value/measureThumb cover the rest.
  React.useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    measureThumb()
    const btn = value !== undefined ? btnRefs.current.get(value) : undefined
    if (btn) {
      const target = btn.offsetLeft - (el.clientWidth - btn.offsetWidth) / 2
      el.scrollTo({
        left: Math.max(0, target),
        behavior: reduce ? "auto" : "smooth",
      })
    }
    updateFades()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optionsKey re-triggers on chip-set changes
  }, [value, optionsKey, measureThumb, updateFades, reduce])

  // Keep the thumb + fades honest as the control resizes (chips reflow;
  // fits ⇄ overflows).
  React.useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      measureThumb()
      updateFades()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [measureThumb, updateFades])

  // Number-key shortcuts (1..N). Latest options/select/mode live in refs so
  // the listener is bound once and never goes stale even though the parent
  // passes fresh arrays each render. In "scoped" mode the keys only apply
  // while this instance is hovered or holds focus, so multiple mounted
  // controls never fight over one keypress.
  const optionsRef = React.useRef(options)
  optionsRef.current = options
  const selectRef = React.useRef(select)
  selectRef.current = select
  const hotkeysRef = React.useRef(hotkeys)
  hotkeysRef.current = hotkeys
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mode = hotkeysRef.current
      if (mode === "off") return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      )
        return
      if (mode === "scoped") {
        const el = pillRef.current
        if (!el) return
        if (!el.matches(":hover") && !el.contains(document.activeElement))
          return
      }
      const n = Number(event.key)
      const opts = optionsRef.current
      if (!Number.isInteger(n) || n < 1 || n > opts.length) return
      event.preventDefault()
      selectRef.current(opts[n - 1].value)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  // Reduced motion: state changes should read without travel.
  const transition = reduce
    ? { duration: 0 }
    : { type: "spring" as const, ...DEFAULT_SPRING, ...spring }

  // Fade the scroll content itself (via a mask) at whichever edge still has
  // hidden chips, rather than laying a gradient over it — that dissolves the
  // chips (thumb included) cleanly into the pill with no seam.
  const fade = `${fadeWidth}px`
  const maskImage =
    fades.left && fades.right
      ? `linear-gradient(to right, transparent, #000 ${fade}, #000 calc(100% - ${fade}), transparent)`
      : fades.left
        ? `linear-gradient(to right, transparent, #000 ${fade})`
        : fades.right
          ? `linear-gradient(to right, #000 calc(100% - ${fade}), transparent)`
          : undefined

  return (
    // Rest props (id, data-*, aria, handlers) ride a plain wrapper:
    // spreading HTMLAttributes onto a motion element clashes on
    // drag-handler types.
    <div {...props}>
      {/* layout animates the pill's width as chips come and go;
          overflow-hidden clips the scrolling content (and the thumb) to the
          rounded shape. layoutDependency pins the animation to the option
          set ONLY — without it, motion re-projects on every parent render
          and springs any transient reflow into a vertical bounce. Scoped
          this way, an unchanged chip set animates nothing; a changed one
          morphs its width. */}
      <motion.div
        ref={setRefs}
        layout
        layoutDependency={optionsKey}
        transition={transition}
        className={cn(
          "relative flex min-w-0 max-w-full overflow-hidden rounded-full border bg-background",
          className,
        )}
        style={style}
      >
        <div
          ref={scrollRef}
          onScroll={updateFades}
          style={{ maskImage, WebkitMaskImage: maskImage }}
          className="relative flex min-w-0 items-stretch gap-1 overflow-x-auto p-1 text-sm [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {thumb && (
            <motion.div
              aria-hidden
              className="absolute top-1 bottom-1 left-0 z-0 rounded-full bg-primary"
              initial={false}
              animate={{ x: thumb.left, width: thumb.width }}
              transition={transition}
            />
          )}
          {options.map((option) => {
            const active = option.value === value
            return (
              <motion.button
                key={option.value}
                ref={(node: HTMLButtonElement | null) => {
                  btnRefs.current.set(option.value, node)
                }}
                layout
                layoutDependency={optionsKey}
                initial={false}
                transition={transition}
                type="button"
                aria-pressed={active}
                onClick={() => select(option.value)}
                // shrink-0 keeps chips at their natural width so they
                // overflow into a horizontal scroll instead of squashing.
                // py-2.5 nudges the bar toward iOS tab-bar height on
                // mobile; py-2 from sm up. Active text goes
                // primary-foreground over the thumb, but stays dark until
                // the thumb is measured (avoids an invisible-label flash
                // on first paint).
                className={cn(
                  "relative z-10 shrink-0 whitespace-nowrap rounded-full px-4 py-2.5 text-center transition-colors sm:py-2",
                  active
                    ? thumb
                      ? "text-primary-foreground"
                      : "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {typeof option.label === "function"
                  ? option.label({ active })
                  : option.label}
              </motion.button>
            )
          })}
        </div>
      </motion.div>
    </div>
  )
}

export const SegmentedControl = React.forwardRef(SegmentedControlInner) as <
  T extends string,
>(
  props: SegmentedControlProps<T> & {
    ref?: React.ForwardedRef<HTMLDivElement>
  },
) => React.ReactElement
