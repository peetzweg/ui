"use client"

import { Glass } from "@/registry/new-york/ui/glass"

/**
 * A still lens over busy content. The lens refracts a region of its own
 * children — here a gradient headline — so the text bends and the colors
 * split (strong `chromaticAberration`). Drag is off; the lens stays centered.
 */
export function GlassCardDemo() {
  return (
    <Glass
      width={240}
      height={110}
      radius={28}
      x={0.5}
      y={0.5}
      strength={0.14}
      chromaticAberration={0.9}
      curvature={0.4}
      depth={12}
      glow={0.5}
      edgeHighlight={0.7}
      className="overflow-hidden rounded-2xl"
    >
      <div className="grid gap-2 bg-gradient-to-br from-fuchsia-500 via-orange-400 to-sky-500 p-8 text-3xl font-extrabold uppercase tracking-tight text-white">
        <span>Liquid glass</span>
        <span>bends the</span>
        <span>pixels behind</span>
        <span>1234567890</span>
      </div>
    </Glass>
  )
}
