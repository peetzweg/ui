"use client"

import * as React from "react"

import {
  createRefractionRenderer,
  generateComboMap,
  type ComboRegion,
  type RefractionFrame,
  type RefractionRenderer,
} from "@/registry/new-york/lib/glass-webgl"
import { cn } from "@/lib/utils"

/**
 * A glass lens — circle or rounded-rect — positioned over the video. `x`/`y`
 * are the lens *center* in CSS px relative to the `GlassVideo` box. At most
 * three circles and one rect are refracted at once (the shader's budget).
 */
export type GlassVideoLens =
  | {
      shape: "circle"
      x: number
      y: number
      radius: number
      /** Geometric press scale (1 = rest, <1 shrinks). Animate for a press effect. */
      pressScale?: number
    }
  | {
      shape: "rect"
      x: number
      y: number
      width: number
      height: number
      radius?: number
    }

/**
 * GlassVideo — glass lenses that refract a *live, playing video* on the GPU.
 *
 * SVG filters can't refract live video reliably (Safari especially), so this
 * primitive uses a WebGL shader (see `glass-webgl` lib). It owns the canvas and
 * the per-frame draw; **you own the video source and the lens layout** (pass
 * lenses positioned wherever your controls are). A single pass refracts up to
 * three circular lenses + one bar — enough for play / skip / scrub controls
 * (see the `GlassVideoControls` preset).
 *
 * Supply the source either as `src` (an internal `<video>` is created, muted +
 * looping + inline) or via `sourceRef` pointing at a `<video>`/`<canvas>` you
 * control. Cross-origin video must be CORS-enabled or the GPU upload taints.
 *
 * Prop-spread note: extra props land on the container `<div>`;
 * `className`/`style` style that container.
 */
export interface GlassVideoProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Video URL; an internal muted/looping/inline `<video>` is created for it. */
  src?: string
  /** Provide your own texture source instead of `src` (video or canvas you drive). */
  sourceRef?: React.RefObject<HTMLVideoElement | HTMLCanvasElement | null>
  /** Lenses to refract (≤ 3 circles + 1 rect). */
  lenses: GlassVideoLens[]
  /** Displacement strength as a fraction of the lens box (~0.1). */
  strength?: number
  /** Per-channel chromatic aberration. */
  chromaticAberration?: number
  /** Refraction blur inside the lens, in px. */
  blur?: number
  /** Width of the refracting edge band in px. */
  depth?: number
  /** Dome curvature, 0–1 (per-circle bulge). */
  curvature?: number
  /** Master specular intensity. */
  specular?: number
  /** Adaptive brightness toward mid-gray, 0–~0.5. */
  adaptiveBrightness?: number
  /** Luma below which the specular is fully additive. */
  specLumaLow?: number
  /** Luma above which the specular is fully multiplicative. */
  specLumaHigh?: number
  /** Inner glow strength, 0–1. */
  glow?: number
  /** Glow spread, 0–1. */
  glowSpread?: number
  /** Glow exponent. */
  glowExponent?: number
  /** Rim edge-highlight strength. */
  edgeHighlight?: number
  /** Edge-highlight band width in px. */
  edgeWidth?: number
  /** Edge-highlight exponent. */
  edgeExponent?: number
  /** Specular light direction in degrees. */
  specularAngle?: number
  /** Pause the internal `<video>` (only when using `src`). */
  paused?: boolean
}

const PAD = 48 // bbox margin (px) so displacement near a lens edge isn't clipped

export const GlassVideo = React.forwardRef<HTMLDivElement, GlassVideoProps>(
  function GlassVideo(
    {
      src,
      sourceRef,
      lenses,
      strength = 0.12,
      chromaticAberration = 0.4,
      blur = 0.5,
      depth = 8,
      curvature = 0.5,
      specular = 1,
      adaptiveBrightness = 0.18,
      specLumaLow = 0.3,
      specLumaHigh = 0.7,
      glow = 0.5,
      glowSpread = 0.5,
      glowExponent = 1.5,
      edgeHighlight = 0.7,
      edgeWidth = 2,
      edgeExponent = 1.5,
      specularAngle = 45,
      paused = false,
      className,
      style,
      children,
      ...props
    },
    ref,
  ) {
    const containerRef = React.useRef<HTMLDivElement | null>(null)
    const internalVideoRef = React.useRef<HTMLVideoElement | null>(null)
    const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
    const rendererRef = React.useRef<RefractionRenderer | null>(null)
    const mapCanvasRef = React.useRef<HTMLCanvasElement | null>(null)
    const bboxRef = React.useRef({ x: 0, y: 0, w: 1, h: 1 })
    const sizeRef = React.useRef({ w: 1, h: 1 })

    // Latest props the rAF loop reads (so the loop binds once).
    const lensesRef = React.useRef(lenses)
    lensesRef.current = lenses
    const paramsRef = React.useRef({
      strength,
      chromaticAberration,
      blur,
      specular,
      adaptiveBrightness,
      specLumaLow,
      specLumaHigh,
    })
    paramsRef.current = {
      strength,
      chromaticAberration,
      blur,
      specular,
      adaptiveBrightness,
      specLumaLow,
      specLumaHigh,
    }

    const setRefs = React.useCallback(
      (node: HTMLDivElement | null) => {
        containerRef.current = node
        if (typeof ref === "function") ref(node)
        else if (ref) ref.current = node
      },
      [ref],
    )

    const getSource = React.useCallback((): HTMLVideoElement | HTMLCanvasElement | null => {
      return sourceRef?.current ?? internalVideoRef.current
    }, [sourceRef])

    // Recompute the bounding box around the lenses and (re)bake the map.
    const rebuild = React.useCallback(() => {
      const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)
      const ls = lensesRef.current
      if (!ls.length) return
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const l of ls) {
        const hw = l.shape === "circle" ? l.radius : l.width / 2
        const hh = l.shape === "circle" ? l.radius : l.height / 2
        minX = Math.min(minX, l.x - hw)
        minY = Math.min(minY, l.y - hh)
        maxX = Math.max(maxX, l.x + hw)
        maxY = Math.max(maxY, l.y + hh)
      }
      const bbox = {
        x: minX - PAD,
        y: minY - PAD,
        w: maxX - minX + 2 * PAD,
        h: maxY - minY + 2 * PAD,
      }
      bboxRef.current = bbox

      if (!mapCanvasRef.current) mapCanvasRef.current = document.createElement("canvas")
      const mc = mapCanvasRef.current
      const resW = Math.min(2048, Math.round(bbox.w * dpr * 1.5))
      mc.width = Math.max(2, resW)
      mc.height = Math.max(2, Math.round(resW * (bbox.h / bbox.w)))

      const regions: ComboRegion[] = ls.slice(0, 4).map((l) =>
        l.shape === "circle"
          ? { cx: l.x - bbox.x, cy: l.y - bbox.y, hw: l.radius }
          : {
              isRect: true,
              cx: l.x - bbox.x,
              cy: l.y - bbox.y,
              hw: l.width / 2,
              hh: l.height / 2,
              cornerRadius: l.radius ?? 0,
              domeDepth: 0,
            },
      )
      generateComboMap(mc, bbox.w, bbox.h, regions, {
        depth,
        domeDepth: Math.max(0, Math.min(1, curvature)) * 40,
        specularRotation: specularAngle,
        glowStrength: glow,
        glowSpread,
        glowExponent,
        edgeStrength: edgeHighlight,
        edgeWidth,
        edgeExponent,
      })
      rendererRef.current?.updateMap(mc)
    }, [
      depth,
      curvature,
      glow,
      glowSpread,
      glowExponent,
      edgeHighlight,
      edgeWidth,
      edgeExponent,
      specularAngle,
    ])

    // Renderer lifecycle + render loop.
    React.useEffect(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      const renderer = createRefractionRenderer(canvas)
      rendererRef.current = renderer
      if (!renderer) return

      let raf = 0
      let tainted = false
      const tick = () => {
        const source = getSource()
        const container = containerRef.current
        if (source && container && !tainted) {
          const isVideo = source instanceof HTMLVideoElement
          if (!isVideo || (source.videoWidth > 0 && source.videoHeight > 0)) {
            const dpr = Math.min(2, window.devicePixelRatio || 1)
            const Wcss = sizeRef.current.w
            const Hcss = sizeRef.current.h
            const bbox = bboxRef.current
            const p = paramsRef.current
            const ls = lensesRef.current
            const circles = ls.filter((l) => l.shape === "circle").slice(0, 3) as Extract<
              GlassVideoLens,
              { shape: "circle" }
            >[]
            const bar = ls.find((l) => l.shape === "rect") as
              | Extract<GlassVideoLens, { shape: "rect" }>
              | undefined

            const bScaleX = p.strength * (bbox.w / Wcss)
            const bScaleY = p.strength * (bbox.h / Hcss)
            const frameCircles: Array<[number, number, number]> = [0, 1, 2].map((i) => {
              const c = circles[i]
              return c
                ? [(c.x - bbox.x) * dpr, (c.y - bbox.y) * dpr, c.radius * dpr]
                : [0, 0, 0]
            }) as Array<[number, number, number]>
            const scale: [number, number, number] = [
              circles[0]?.pressScale ?? 1,
              circles[1]?.pressScale ?? 1,
              circles[2]?.pressScale ?? 1,
            ]
            const frame: RefractionFrame = {
              containerW: Wcss * dpr,
              blurAmount: p.blur,
              chromaAmount: p.chromaticAberration,
              specularStrength: p.specular,
              adaptStrength: p.adaptiveBrightness,
              specLumaLow: p.specLumaLow,
              specLumaHigh: p.specLumaHigh,
              bbox: [bbox.x / Wcss, bbox.y / Hcss, bbox.w / Wcss, bbox.h / Hcss],
              bboxSize: [bbox.w * dpr, bbox.h * dpr],
              circles: frameCircles,
              scale,
              scaleX: [bScaleX, bScaleX, bScaleX],
              scaleY: [bScaleY, bScaleY, bScaleY],
              bar: bar
                ? [
                    (bar.x - bbox.x) * dpr,
                    (bar.y - bbox.y) * dpr,
                    bar.width * dpr,
                    bar.height * dpr,
                    (bar.radius ?? 0) * dpr,
                  ]
                : null,
              barScaleX: bScaleX,
              barScaleY: bScaleY,
            }
            try {
              renderer.render(source, Math.round(Wcss * dpr), Math.round(Hcss * dpr), frame)
            } catch {
              // Cross-origin source without CORS taints the GPU upload. Stop
              // trying and let the underlying media show through the (now
              // transparent) canvas instead of throwing every frame.
              tainted = true
              const c = canvasRef.current
              if (c) c.style.display = "none"
            }
          }
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      return () => {
        cancelAnimationFrame(raf)
        renderer.dispose()
        rendererRef.current = null
      }
    }, [getSource])

    // Track container size; rebuild the map on size change.
    React.useEffect(() => {
      const el = containerRef.current
      if (!el || typeof ResizeObserver === "undefined") return
      const ro = new ResizeObserver(() => {
        const r = el.getBoundingClientRect()
        sizeRef.current = { w: r.width || 1, h: r.height || 1 }
        rebuild()
      })
      ro.observe(el)
      const r = el.getBoundingClientRect()
      sizeRef.current = { w: r.width || 1, h: r.height || 1 }
      rebuild()
      return () => ro.disconnect()
    }, [rebuild])

    // Rebuild when lens layout (JSON) or shape params change.
    const lensKey = JSON.stringify(
      lenses.map((l) =>
        l.shape === "circle"
          ? ["c", l.x, l.y, l.radius]
          : ["r", l.x, l.y, l.width, l.height, l.radius ?? 0],
      ),
    )
    React.useEffect(() => {
      rebuild()
    }, [rebuild, lensKey])

    // Internal video play/pause.
    React.useEffect(() => {
      const v = internalVideoRef.current
      if (!v || !src) return
      if (paused) v.pause()
      else void v.play().catch(() => {})
    }, [paused, src])

    return (
      <div
        ref={setRefs}
        className={cn("relative overflow-hidden", className)}
        style={style}
        {...props}
      >
        {src && (
          <video
            ref={internalVideoRef}
            src={src}
            muted
            loop
            playsInline
            autoPlay
            crossOrigin="anonymous"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        {children}
      </div>
    )
  },
)
