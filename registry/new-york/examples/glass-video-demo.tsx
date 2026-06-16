"use client"

import * as React from "react"

import { GlassVideo, type GlassVideoLens } from "@/registry/new-york/ui/glass-video"

/**
 * GlassVideo refracting a *moving* source on the GPU. To keep the demo
 * network-free the source is an animated canvas (a scrolling grid — its high
 * frequency makes the refraction obvious); in real use you'd pass a `src`
 * video instead. Move your pointer to drag the lens across the whole frame.
 */
export function GlassVideoDemo() {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const wrapRef = React.useRef<HTMLDivElement | null>(null)
  const [lens, setLens] = React.useState({ x: 0.5, y: 0.5 })

  // Animate the canvas "video": a drifting grid + sliding wordmark.
  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = 960
    canvas.height = 540
    const ctx = canvas.getContext("2d")!
    let raf = 0
    let t = 0
    const draw = () => {
      t += 16
      const { width: W, height: H } = canvas
      ctx.fillStyle = "#0b0c1f"
      ctx.fillRect(0, 0, W, H)
      const sp = 56
      const off = (t / 26) % sp
      ctx.lineWidth = 2
      ctx.strokeStyle = "rgba(120,160,255,0.55)"
      ctx.beginPath()
      for (let x = -sp; x < W + sp; x += sp) {
        ctx.moveTo(x + off, 0)
        ctx.lineTo(x + off, H)
      }
      for (let y = -sp; y < H + sp; y += sp) {
        ctx.moveTo(0, y + off)
        ctx.lineTo(W, y + off)
      }
      ctx.stroke()
      ctx.fillStyle = "rgba(255,255,255,0.95)"
      ctx.font = "bold 88px sans-serif"
      ctx.fillText("LIQUID GLASS", 40 + 24 * Math.sin(t / 900), H / 2 + 30)
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  const onMove = (e: React.PointerEvent) => {
    const r = wrapRef.current?.getBoundingClientRect()
    if (!r) return
    setLens({
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
    })
  }

  // Lens position is stored as a fraction so it tracks the box at any size.
  const [size, setSize] = React.useState({ w: 1, h: 1 })
  React.useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize({ w: r.width || 1, h: r.height || 1 })
    })
    ro.observe(el)
    const r = el.getBoundingClientRect()
    setSize({ w: r.width || 1, h: r.height || 1 })
    return () => ro.disconnect()
  }, [])

  const lenses: GlassVideoLens[] = [
    { shape: "circle", x: lens.x * size.w, y: lens.y * size.h, radius: 72 },
  ]

  return (
    <div
      ref={wrapRef}
      onPointerMove={onMove}
      className="relative h-full min-h-[320px] w-full cursor-crosshair overflow-hidden"
    >
      <canvas ref={canvasRef} className="hidden" />
      <GlassVideo
        sourceRef={canvasRef}
        lenses={lenses}
        className="absolute inset-0 h-full w-full"
        chromaticAberration={0.6}
        curvature={0.7}
        depth={10}
        glow={0.5}
        edgeHighlight={0.8}
      />
    </div>
  )
}
