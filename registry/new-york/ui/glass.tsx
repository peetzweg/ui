"use client"

import * as React from "react"

import { renderToDataUrl } from "@/registry/new-york/lib/displacement-map"
import { cn } from "@/lib/utils"

/**
 * Glass — a lens that refracts the content it wraps, via SVG
 * `feDisplacementMap`.
 *
 * The component owns *mechanics only*: it generates a displacement map from a
 * rounded-rect signed-distance field and drives an SVG filter applied to your
 * content. Everything you see refracted is the browser's own paint of
 * `children` (text stays selectable, links clickable, video keeps playing) —
 * so **you own the content and its appearance**; the lens just bends a region
 * of it.
 *
 * Cross-browser by construction: the filter runs on the painted content, not a
 * `backdrop-filter`, so it works in Chrome, Safari and Firefox. It uses
 * `objectBoundingBox` filter units everywhere except iOS WebKit (which
 * misplaces sub-regions), and assigns a fresh filter id per update on Safari
 * (which otherwise serves stale cached output).
 *
 * Controlled or uncontrolled lens position (`x`/`y` as 0–1 fractions of the
 * box), and `draggable` to move it with a pointer. Moving the lens only shifts
 * the filter's sub-region; the map regenerates only when the lens changes
 * *shape*, never when it changes *place*.
 *
 * Prop-spread note: extra props land on the outer container `<div>`;
 * `className`/`style` style that container. The filter is applied to an inner
 * wrapper around `children`.
 */
export interface GlassProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onDrag"> {
  /** Content the lens refracts. The lens bends a region of its painted pixels. */
  children?: React.ReactNode
  /** Lens width in px. */
  width?: number
  /** Lens height in px. */
  height?: number
  /** Corner radius in px, or `"auto"` for a full pill/circle. */
  radius?: number | "auto"
  /**
   * Displacement strength. In `objectBoundingBox` units this is a fraction of
   * the box (≈ how far edge pixels bend); ~0.1 is a gentle lens.
   */
  strength?: number
  /** Per-channel chromatic aberration (R/G/B sampled at slightly different scales). */
  chromaticAberration?: number
  /** Gaussian blur (frost) applied inside the lens, in px. */
  blur?: number
  /** Width of the refracting edge band in px — the thickness of the glass rim. */
  depth?: number
  /** Dome curvature, 0–1; `0` refracts only at the rim, `1` is a full spherical dome. */
  curvature?: number
  /** Edge splay: `1` = none, `< 1` straightens displacement near the sides. */
  splay?: number
  /** Inner specular glow strength, 0–1. */
  glow?: number
  /** Glow spread along the specular axis, 0–1. */
  glowSpread?: number
  /** Glow falloff exponent. */
  glowExponent?: number
  /** Rim edge-highlight strength, 0–1. */
  edgeHighlight?: number
  /** Edge-highlight band width in px. */
  edgeWidth?: number
  /** Edge-highlight falloff exponent. */
  edgeExponent?: number
  /** Master intensity of the baked specular pass (glow + edge), 0–2. */
  specular?: number
  /** Specular light direction in degrees. */
  specularAngle?: number
  /** Displacement-map resolution in px. Higher = crisper rim, costlier to regen. */
  quality?: number
  /** Controlled lens center X as a 0–1 fraction of the box. */
  x?: number
  /** Controlled lens center Y as a 0–1 fraction of the box. */
  y?: number
  /** Initial lens center X when uncontrolled (default 0.5). */
  defaultX?: number
  /** Initial lens center Y when uncontrolled (default 0.5). */
  defaultY?: number
  /** Allow dragging the lens with a pointer. */
  draggable?: boolean
  /** Fires with the lens center (0–1 fractions) whenever it moves. */
  onPositionChange?: (pos: { x: number; y: number }) => void
  /** Extra classes on the inner element that carries the filter. */
  filteredClassName?: string
}

const SVG_NS = "http://www.w3.org/2000/svg"

const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1))

const isSafari = () =>
  typeof navigator !== "undefined" &&
  (isIOS() ||
    /^((?!chrome|chromium|android).)*safari/i.test(navigator.userAgent))

const CHANNEL_MATRICES = [
  "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
  "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
  "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0",
]

export const Glass = React.forwardRef<HTMLDivElement, GlassProps>(
  function Glass(
    {
      children,
      width = 160,
      height = 120,
      radius = "auto",
      strength = 0.1,
      chromaticAberration = 0.2,
      blur = 0,
      depth = 10,
      curvature = 0.65,
      splay = 1,
      glow = 0.1,
      glowSpread = 1,
      glowExponent = 1.5,
      edgeHighlight = 0.25,
      edgeWidth = 3,
      edgeExponent = 1.5,
      specular = 1,
      specularAngle = 45,
      quality = 512,
      x: xProp,
      y: yProp,
      defaultX = 0.5,
      defaultY = 0.5,
      draggable = false,
      onPositionChange,
      className,
      filteredClassName,
      style,
      ...props
    },
    ref,
  ) {
    const id = React.useId().replace(/:/g, "")
    const isControlled = xProp !== undefined || yProp !== undefined

    const [internal, setInternal] = React.useState({ x: defaultX, y: defaultY })
    const pos = {
      x: xProp ?? internal.x,
      y: yProp ?? internal.y,
    }
    // Live mirror so the once-bound pointer handlers read the latest position.
    const posRef = React.useRef(pos)
    posRef.current = pos

    const containerRef = React.useRef<HTMLDivElement | null>(null)
    const filteredRef = React.useRef<HTMLDivElement | null>(null)
    const filterRef = React.useRef<SVGFilterElement | null>(null)
    const feImageRef = React.useRef<SVGFEImageElement | null>(null)
    const blurRef = React.useRef<SVGFEGaussianBlurElement | null>(null)
    const dispRefs = React.useRef<SVGFEDisplacementMapElement[]>([])
    const specularRef = React.useRef<SVGFECompositeElement | null>(null)
    const mapCanvasRef = React.useRef<HTMLCanvasElement | null>(null)
    const versionRef = React.useRef(0)
    const lensRegionRef = React.useRef<SVGElement[]>([])

    const setRefs = React.useCallback(
      (node: HTMLDivElement | null) => {
        containerRef.current = node
        if (typeof ref === "function") ref(node)
        else if (ref) ref.current = node
      },
      [ref],
    )

    const halfW = width / 2
    const halfH = height / 2
    const cornerRadius =
      radius === "auto"
        ? Math.min(halfW, halfH)
        : Math.min(radius, Math.min(halfW, halfH))

    // ---- Map generation: only when the lens *shape* changes. -------------
    React.useEffect(() => {
      if (!mapCanvasRef.current) mapCanvasRef.current = document.createElement("canvas")
      const url = renderToDataUrl(
        {
          size: quality,
          halfWidth: halfW,
          halfHeight: halfH,
          radius: cornerRadius,
          depth,
          domeDepth: Math.max(0, Math.min(1, curvature)) * Math.min(halfW, halfH),
          splay,
          glow,
          glowSpread,
          glowExponent,
          edgeHighlight,
          edgeWidth,
          edgeExponent,
          specularAngle,
        },
        mapCanvasRef.current,
      )
      feImageRef.current?.setAttribute("href", url)
      // A new map invalidates the cached filter on Safari; re-apply below.
      applyFast()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      quality,
      halfW,
      halfH,
      cornerRadius,
      depth,
      curvature,
      splay,
      glow,
      glowSpread,
      glowExponent,
      edgeHighlight,
      edgeWidth,
      edgeExponent,
      specularAngle,
    ])

    // ---- Fast path: reposition the lens sub-region + scales/blur/specular.
    const applyFast = React.useCallback(() => {
      const filter = filterRef.current
      const filtered = filteredRef.current
      if (!filter || !filtered) return
      const rect = filtered.getBoundingClientRect()
      const W = rect.width
      const H = rect.height
      if (W <= 0 || H <= 0) return

      const ios = isIOS()
      const left = posRef.current.x * W - halfW
      const top = posRef.current.y * H - halfH
      const bias = 0.5 // shrink the sub-region slightly to avoid edge artifacts
      const sx = ios ? 1 : 1 / W
      const sy = ios ? 1 : 1 / H
      if (ios) {
        filter.setAttribute("width", String(W))
        filter.setAttribute("height", String(H))
      }
      const fx = String((left + bias) * sx)
      const fy = String((top + bias) * sy)
      const fw = String(Math.max(0, 2 * halfW - 2 * bias) * sx)
      const fh = String(Math.max(0, 2 * halfH - 2 * bias) * sy)
      if (!lensRegionRef.current.length) {
        lensRegionRef.current = Array.from(filter.querySelectorAll("[data-lens]"))
      }
      for (const el of lensRegionRef.current) {
        el.setAttribute("x", fx)
        el.setAttribute("y", fy)
        el.setAttribute("width", fw)
        el.setAttribute("height", fh)
      }

      // In objectBoundingBox a scale of `s` resolves to s·√(W²+H²)/√2 px; on
      // iOS userSpaceOnUse we apply that conversion ourselves so `strength`
      // means the same everywhere.
      const s = ios ? (strength * Math.sqrt(W * W + H * H)) / Math.SQRT2 : strength
      const scales = [
        s * (1 + 0.2 * chromaticAberration),
        s * (1 + 0.1 * chromaticAberration),
        s,
      ]
      const blurInput = blur > 0 ? "blurred" : "SourceGraphic"
      dispRefs.current.forEach((el, i) => {
        if (!el) return
        el.setAttribute("scale", String(scales[i]))
        el.setAttribute("in", blurInput)
      })
      blurRef.current?.setAttribute(
        "stdDeviation",
        ios ? `${blur} ${blur}` : `${blur / W} ${blur / H}`,
      )
      specularRef.current?.setAttribute("k2", String(specular))

      if (isSafari()) {
        filter.id = `${id}-v${++versionRef.current}`
        filtered.style.filter = `url(#${filter.id})`
      } else if (!filter.id) {
        filter.id = id
        filtered.style.filter = `url(#${id})`
      }
    }, [halfW, halfH, strength, chromaticAberration, blur, specular, id])

    // Re-apply on fast-prop changes and on resize.
    React.useEffect(() => {
      applyFast()
    }, [applyFast, pos.x, pos.y])

    React.useEffect(() => {
      const el = filteredRef.current
      if (!el || typeof ResizeObserver === "undefined") return
      const ro = new ResizeObserver(() => applyFast())
      ro.observe(el)
      return () => ro.disconnect()
    }, [applyFast])

    // ---- Dragging --------------------------------------------------------
    const onPointerDown = React.useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!draggable) return
        ;(e.target as Element).setPointerCapture?.(e.pointerId)
      },
      [draggable],
    )
    const onPointerMove = React.useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!draggable || !(e.buttons & 1)) return
        const rect = filteredRef.current?.getBoundingClientRect()
        if (!rect) return
        const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
        const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
        if (!isControlled) setInternal({ x: nx, y: ny })
        onPositionChange?.({ x: nx, y: ny })
      },
      [draggable, isControlled, onPositionChange],
    )

    return (
      <div
        ref={setRefs}
        className={cn(
          "relative inline-block",
          draggable && "cursor-grab active:cursor-grabbing",
          className,
        )}
        style={style}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        {...props}
      >
        <div
          ref={filteredRef}
          className={cn(filteredClassName)}
          style={{ willChange: "filter" }}
        >
          {children}
        </div>

        <svg
          aria-hidden
          width="0"
          height="0"
          style={{ position: "absolute" }}
          ref={(node) => {
            // Cache the lens-region element list once the filter mounts.
            lensRegionRef.current = node
              ? Array.from(node.querySelectorAll("[data-lens]"))
              : []
          }}
        >
          <defs>
            <filter
              ref={filterRef}
              filterUnits="objectBoundingBox"
              primitiveUnits="objectBoundingBox"
              colorInterpolationFilters="sRGB"
              x={0}
              y={0}
              width={1}
              height={1}
            >
              <feFlood floodColor="rgb(128,128,128)" floodOpacity={1} result="mapBg" />
              <feImage
                ref={feImageRef}
                data-lens=""
                preserveAspectRatio="none"
                result="rawMap"
              />
              <feComposite in="rawMap" in2="mapBg" operator="over" result="map" />
              <feGaussianBlur
                ref={blurRef}
                in="SourceGraphic"
                stdDeviation="0 0"
                result="blurred"
              />
              {CHANNEL_MATRICES.map((values, i) => (
                <React.Fragment key={i}>
                  <feDisplacementMap
                    ref={(el) => {
                      if (el) dispRefs.current[i] = el
                    }}
                    data-lens=""
                    in="SourceGraphic"
                    in2="map"
                    scale={0}
                    xChannelSelector="R"
                    yChannelSelector="G"
                  />
                  <feColorMatrix
                    type="matrix"
                    values={values}
                    result={["dispR", "dispG", "dispB"][i]}
                  />
                </React.Fragment>
              ))}
              <feComposite
                in="dispR"
                in2="dispG"
                operator="arithmetic"
                k1={0}
                k2={1}
                k3={1}
                k4={0}
              />
              <feComposite
                in2="dispB"
                operator="arithmetic"
                k1={0}
                k2={1}
                k3={1}
                k4={0}
                result="lensResult"
              />
              <feColorMatrix
                in="map"
                type="matrix"
                values={`0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 1 0 ${-128 / 255}`}
                result="specMask"
              />
              <feComposite
                ref={specularRef}
                in="specMask"
                in2="lensResult"
                operator="arithmetic"
                k1={0}
                k2={specular}
                k3={1}
                k4={0}
                result="lensResult"
              />
              {/* The map's alpha is the exact lens shape: clip refraction to it
                  and punch the same shape out of the source. */}
              <feColorMatrix
                in="rawMap"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="lensShape"
              />
              <feComposite in="lensResult" in2="lensShape" operator="in" result="lensResult" />
              <feComposite in="SourceGraphic" in2="lensShape" operator="out" result="holedSG" />
              <feComposite in="lensResult" in2="holedSG" operator="over" />
            </filter>
          </defs>
        </svg>
      </div>
    )
  },
)
