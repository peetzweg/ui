"use client"

import * as React from "react"

import { SegmentedControl } from "@/registry/new-york/ui/segmented-control"

const METRICS = [
  { value: "commits", label: "Commits" },
  { value: "prs", label: "Pull Requests" },
  { value: "issues", label: "Issues" },
  { value: "reviews", label: "Reviews" },
  { value: "repos", label: "Repositories" },
  { value: "followers", label: "Followers" },
  { value: "stars", label: "Stars" },
]

const DEVS = [
  { name: "grace", tint: "bg-violet-500" },
  { name: "ada", tint: "bg-emerald-500" },
  { name: "margaret", tint: "bg-amber-500" },
  { name: "dennis", tint: "bg-sky-500" },
  { name: "barbara", tint: "bg-rose-500" },
  { name: "ken", tint: "bg-teal-500" },
  { name: "donald", tint: "bg-indigo-500" },
  { name: "linus", tint: "bg-orange-500" },
]

// Deterministic fake leaderboard counts: stable per (dev, metric), and the
// ordering shuffles when the metric changes so the list visibly reacts.
function count(dev: number, metric: number) {
  return ((dev * 37 + metric * 91) % 887) + 113
}

export function SegmentedControlFloatingDemo() {
  const [metric, setMetric] = React.useState("commits")
  const metricIndex = METRICS.findIndex((m) => m.value === metric)
  const rows = DEVS.map((dev, i) => ({ ...dev, count: count(i, metricIndex) }))
    .sort((a, b) => b.count - a.count)

  return (
    <div className="relative h-[360px] w-full max-w-[320px] overflow-hidden rounded-3xl border bg-background shadow-sm">
      <div className="h-full overflow-y-auto px-4 pt-4 pb-20">
        <p className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {METRICS[metricIndex].label} this year
        </p>
        {rows.map((row, i) => (
          <div
            key={row.name}
            className="flex items-center gap-3 border-b py-2.5 text-sm last:border-b-0"
          >
            <span className="w-4 text-right text-xs text-muted-foreground tabular-nums">
              {i + 1}
            </span>
            <span
              className={`flex size-7 items-center justify-center rounded-full text-[11px] font-semibold text-white uppercase ${row.tint}`}
            >
              {row.name[0]}
            </span>
            <span className="flex-1 font-medium">{row.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {row.count.toLocaleString("en-US")}
            </span>
          </div>
        ))}
      </div>
      {/* The floating-tab-bar placement: the consumer pins the control to
          the bottom edge; the control itself only fills the width it's
          given and scrolls the rest. */}
      <div className="absolute inset-x-0 bottom-3 flex justify-center px-3">
        <SegmentedControl
          options={METRICS}
          value={metric}
          onValueChange={setMetric}
          className="shadow-lg"
        />
      </div>
    </div>
  )
}
