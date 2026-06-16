"use client"

import { Glass } from "@/registry/new-york/ui/glass"

/** Drag the lens across the photo to refract it. */
export function GlassDemo() {
  return (
    <Glass
      width={150}
      height={150}
      radius="auto"
      draggable
      strength={0.12}
      chromaticAberration={0.4}
      curvature={0.7}
      depth={14}
      className="overflow-hidden rounded-xl"
    >
      <img
        src="https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=640&h=420&q=80"
        alt="Landscape"
        width={640}
        height={420}
        className="block h-auto w-[420px] max-w-full select-none"
        draggable={false}
      />
    </Glass>
  )
}
