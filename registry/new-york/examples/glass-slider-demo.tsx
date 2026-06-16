"use client"

import * as React from "react"

import { GlassSlider } from "@/registry/new-york/ui/glass-slider"

export function GlassSliderDemo() {
  const [value, setValue] = React.useState(40)
  return (
    <div className="flex flex-col items-center gap-4">
      <GlassSlider value={value} onValueChange={setValue} />
      <span className="text-sm tabular-nums text-muted-foreground">{value}</span>
    </div>
  )
}
