"use client"

import * as React from "react"
import { Pause, Play, Rewind, FastForward } from "lucide-react"

import { GlassVideo, type GlassVideoLens } from "@/registry/new-york/ui/glass-video"
import { cn } from "@/lib/utils"

/**
 * GlassVideoControls — a player whose transport controls **are glass lenses
 * refracting the footage** behind them. A preset over
 * [GlassVideo](./glass-video): it lays out three circular lenses (skip-back /
 * play-pause / skip-forward) plus a rounded-rect scrub-bar lens, draws icons
 * over them, shrinks each control on press, and tracks a playhead.
 *
 * Drive it two ways:
 * - `src` — an internal `<video>` is created and the controls really play /
 *   pause / seek it.
 * - `sourceRef` — refract any `<canvas>`/`<video>` you own; with a non-video
 *   source the controls run a synthetic timeline (`duration` seconds) so
 *   play / pause / scrub still work, and `onPlayingChange` lets you pause your
 *   own animation in sync.
 */
export interface GlassVideoControlsProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "onPlay" | "onPause"> {
  /** Video URL (same-origin or CORS-enabled). */
  src?: string
  /** Refract a source you own instead of `src` (canvas or video). */
  sourceRef?: React.RefObject<HTMLVideoElement | HTMLCanvasElement | null>
  /** Synthetic-timeline length in seconds when there's no real video. */
  duration?: number
  /** Seconds the skip buttons jump. */
  skipSeconds?: number
  /** Start playing on mount. */
  autoPlay?: boolean
  /** Notified when play state flips (e.g. to pause your own canvas animation). */
  onPlayingChange?: (playing: boolean) => void
}

const easeTo = (cur: number, target: number) => cur + (target - cur) * 0.3

export const GlassVideoControls = React.forwardRef<
  HTMLDivElement,
  GlassVideoControlsProps
>(function GlassVideoControls(
  {
    src,
    sourceRef,
    duration = 30,
    skipSeconds = 10,
    autoPlay = false,
    onPlayingChange,
    className,
    style,
    ...props
  },
  ref,
) {
  const useVideo = !!src
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const [size, setSize] = React.useState({ w: 640, h: 360 })
  const [playing, setPlaying] = React.useState(autoPlay)
  const [progress, setProgress] = React.useState(0)
  const progressRef = React.useRef(0)
  progressRef.current = progress

  const onPlayingChangeRef = React.useRef(onPlayingChange)
  onPlayingChangeRef.current = onPlayingChange

  const pressTarget = React.useRef({ back: 1, play: 1, fwd: 1 })
  const [press, setPress] = React.useState({ back: 1, play: 1, fwd: 1 })

  const setRefs = React.useCallback(
    (node: HTMLDivElement | null) => {
      containerRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref],
  )

  React.useEffect(() => {
    const el = containerRef.current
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

  // Ease the press scales.
  React.useEffect(() => {
    let raf = 0
    const tick = () => {
      setPress((p) => {
        const t = pressTarget.current
        const next = { back: easeTo(p.back, t.back), play: easeTo(p.play, t.play), fwd: easeTo(p.fwd, t.fwd) }
        return Math.abs(next.back - p.back) < 0.001 &&
          Math.abs(next.play - p.play) < 0.001 &&
          Math.abs(next.fwd - p.fwd) < 0.001
          ? p
          : next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  // Progress: from the <video> when present, else a synthetic clock.
  React.useEffect(() => {
    if (useVideo) {
      const v = videoRef.current
      if (!v) return
      const onTime = () => setProgress(v.duration ? v.currentTime / v.duration : 0)
      v.addEventListener("timeupdate", onTime)
      return () => v.removeEventListener("timeupdate", onTime)
    }
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      if (playing) {
        let next = progressRef.current + dt / duration
        if (next > 1) next -= 1
        setProgress(next)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [useVideo, playing, duration])

  const { w: W, h: H } = size
  const playR = Math.max(26, Math.min(40, H * 0.11))
  const skipR = playR * 0.7
  const gap = playR * 2.4
  const cx = W / 2
  const cy = H - playR - 44
  const barW = Math.min(W * 0.55, W - 64)
  const barCx = cx
  const barCy = cy + playR + 30
  const barH = 10

  const lenses: GlassVideoLens[] = [
    { shape: "circle", x: cx - gap, y: cy, radius: skipR, pressScale: press.back },
    { shape: "circle", x: cx, y: cy, radius: playR, pressScale: press.play },
    { shape: "circle", x: cx + gap, y: cy, radius: skipR, pressScale: press.fwd },
    { shape: "rect", x: barCx, y: barCy, width: barW, height: barH, radius: barH / 2 },
  ]

  const setPlay = (next: boolean) => {
    setPlaying(next)
    onPlayingChangeRef.current?.(next)
    if (useVideo) {
      const v = videoRef.current
      if (v) {
        if (next) void v.play().catch(() => {})
        else v.pause()
      }
    }
  }
  const togglePlay = () => setPlay(!playing)
  const skip = (delta: number) => {
    if (useVideo) {
      const v = videoRef.current
      if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta))
    } else {
      let next = progressRef.current + delta / duration
      next = Math.max(0, Math.min(1, next))
      setProgress(next)
    }
  }
  const seek = (frac: number) => {
    const f = Math.max(0, Math.min(1, frac))
    if (useVideo) {
      const v = videoRef.current
      if (v && v.duration) v.currentTime = f * v.duration
    }
    setProgress(f)
  }

  const pressHandlers = (key: "back" | "play" | "fwd") => ({
    onPointerDown: () => {
      pressTarget.current[key] = 0.82
    },
    onPointerUp: () => {
      pressTarget.current[key] = 1
    },
    onPointerLeave: () => {
      pressTarget.current[key] = 1
    },
  })

  const circleStyle = (lx: number, ly: number, rad: number): React.CSSProperties => ({
    position: "absolute",
    left: lx - rad,
    top: ly - rad,
    width: rad * 2,
    height: rad * 2,
  })

  return (
    <div
      ref={setRefs}
      className={cn("relative overflow-hidden rounded-xl bg-black", className)}
      style={{ aspectRatio: "16 / 9", ...style }}
      {...props}
    >
      {useVideo && (
        <video
          ref={videoRef}
          src={src}
          muted
          loop
          playsInline
          autoPlay={autoPlay}
          crossOrigin="anonymous"
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <GlassVideo
        src={undefined}
        sourceRef={useVideo ? videoRef : sourceRef}
        lenses={lenses}
        className="absolute inset-0 h-full w-full"
        chromaticAberration={0.4}
        blur={0.5}
        depth={8}
        curvature={0.5}
        glow={0.5}
        edgeHighlight={0.7}
        specular={1}
        adaptiveBrightness={0.18}
      />

      <button
        type="button"
        aria-label="Skip back"
        onClick={() => skip(-skipSeconds)}
        {...pressHandlers("back")}
        className="grid place-items-center text-white/90 outline-none"
        style={circleStyle(cx - gap, cy, skipR)}
      >
        <Rewind className="h-5 w-5" fill="currentColor" />
      </button>
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={togglePlay}
        {...pressHandlers("play")}
        className="grid place-items-center text-white outline-none"
        style={circleStyle(cx, cy, playR)}
      >
        {playing ? (
          <Pause className="h-6 w-6" fill="currentColor" />
        ) : (
          <Play className="h-6 w-6 translate-x-0.5" fill="currentColor" />
        )}
      </button>
      <button
        type="button"
        aria-label="Skip forward"
        onClick={() => skip(skipSeconds)}
        {...pressHandlers("fwd")}
        className="grid place-items-center text-white/90 outline-none"
        style={circleStyle(cx + gap, cy, skipR)}
      >
        <FastForward className="h-5 w-5" fill="currentColor" />
      </button>

      {/* Scrub progress + click-to-seek over the bar lens. */}
      <div
        role="slider"
        aria-label="Seek"
        aria-valuenow={Math.round(progress * 100)}
        tabIndex={0}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          seek((e.clientX - r.left) / r.width)
        }}
        className="absolute cursor-pointer overflow-hidden rounded-full bg-white/25"
        style={{ left: barCx - barW / 2, top: barCy - barH / 2, width: barW, height: barH }}
      >
        <div
          className="h-full rounded-full bg-white/80"
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
    </div>
  )
})
