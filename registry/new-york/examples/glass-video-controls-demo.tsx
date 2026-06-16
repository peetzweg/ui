"use client"

import * as React from "react"

import { GlassVideoControls } from "@/registry/new-york/ui/glass-video-controls"

/**
 * Glass transport controls refracting moving footage. To stay network-free the
 * "footage" is an animated grid canvas (its high frequency makes the
 * refraction obvious); in real use you'd pass a `src` video instead. Play /
 * pause freezes the grid, the scrub bar seeks a synthetic timeline.
 */
export function GlassVideoControlsDemo() {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const playingRef = React.useRef(true)

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = 960
    canvas.height = 540
    const ctx = canvas.getContext("2d")!
    let raf = 0
    let t = 0
    let last = performance.now()
    const draw = (now: number) => {
      const dt = now - last
      last = now
      if (playingRef.current) t += dt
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
      ctx.font = "bold 96px sans-serif"
      ctx.fillText("GLASS", 60 + 24 * Math.sin(t / 900), H / 2)
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="w-full max-w-xl">
      <canvas ref={canvasRef} className="hidden" />
      <GlassVideoControls
        sourceRef={canvasRef}
        autoPlay
        duration={24}
        onPlayingChange={(p) => {
          playingRef.current = p
        }}
      />
    </div>
  )
}
