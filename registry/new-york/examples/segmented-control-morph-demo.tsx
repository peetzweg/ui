"use client"

import * as React from "react"

import { SegmentedControl } from "@/registry/new-york/ui/segmented-control"

type Source = "music" | "podcasts"

const SOURCES: { value: Source; label: string }[] = [
  { value: "music", label: "Music" },
  { value: "podcasts", label: "Podcasts" },
]

const TABS: Record<Source, { value: string; label: string }[]> = {
  music: [
    { value: "albums", label: "Albums" },
    { value: "artists", label: "Artists" },
    { value: "songs", label: "Songs" },
    { value: "genres", label: "Genres" },
  ],
  podcasts: [
    { value: "shows", label: "Shows" },
    { value: "episodes", label: "Episodes" },
    { value: "saved", label: "Saved" },
  ],
}

export function SegmentedControlMorphDemo() {
  const [source, setSource] = React.useState<Source>("music")
  const [tab, setTab] = React.useState("albums")

  const options = TABS[source]
  // Selections don't survive a source switch — fall back to the first tab.
  const value = options.some((o) => o.value === tab) ? tab : options[0].value

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <SegmentedControl
        options={SOURCES}
        value={source}
        onValueChange={setSource}
        className="shadow-sm"
      />
      <SegmentedControl
        options={options}
        value={value}
        onValueChange={setTab}
        className="shadow-sm"
      />
      <p className="text-xs text-muted-foreground">
        switch the source — the lower bar morphs its width to the new chip set
      </p>
    </div>
  )
}
