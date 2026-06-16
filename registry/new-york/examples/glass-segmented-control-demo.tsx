"use client"

import * as React from "react"

import { GlassSegmentedControl } from "@/registry/new-york/ui/glass-segmented-control"

export function GlassSegmentedControlDemo() {
  const [value, setValue] = React.useState("day")
  return (
    <GlassSegmentedControl
      value={value}
      onValueChange={setValue}
      options={[
        { value: "day", label: "Day" },
        { value: "week", label: "Week" },
        { value: "month", label: "Month" },
      ]}
    />
  )
}
