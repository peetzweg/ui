"use client"

import * as React from "react"

import { SegmentedControl } from "@/registry/new-york/ui/segmented-control"

type Range = "day" | "week" | "month" | "year"

const RANGES: { value: Range; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
]

const STEPS: Record<Range, string> = {
  day: "9,214",
  week: "61,032",
  month: "248,590",
  year: "3,012,441",
}

export function SegmentedControlDemo() {
  const [range, setRange] = React.useState<Range>("day")

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6">
      <div className="text-center">
        <span className="text-4xl font-semibold tracking-tight tabular-nums">
          {STEPS[range]}
        </span>
        <p className="mt-1 text-sm text-muted-foreground">steps this {range}</p>
      </div>
      <SegmentedControl
        options={RANGES}
        value={range}
        onValueChange={setRange}
        className="shadow-sm"
      />
      <p className="text-xs text-muted-foreground">
        hover the control and press 1–4
      </p>
    </div>
  )
}
