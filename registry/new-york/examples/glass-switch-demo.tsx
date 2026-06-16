"use client"

import * as React from "react"

import { GlassSwitch } from "@/registry/new-york/ui/glass-switch"

export function GlassSwitchDemo() {
  const [on, setOn] = React.useState(true)
  return (
    <div className="flex items-center gap-4">
      <GlassSwitch checked={on} onCheckedChange={setOn} />
      <span className="text-sm text-muted-foreground">
        {on ? "On" : "Off"}
      </span>
    </div>
  )
}
