import { defineConfig } from "vocs/config"

export default defineConfig({
  title: "peetzweg/ui",
  description:
    "A shadcn-compatible registry of animated, motion-based UI primitives.",
  // This GitHub Pages project is served from its custom domain, not from the
  // repository path (`peetzweg.github.io/ui`). Keep all generated URLs rooted
  // at the domain so assets and internal navigation work in production.
  basePath: "/",
  baseUrl: "https://ui.peetzweg.com",
  iconUrl: "/favicon.svg",
  // Emit a fully static site for GitHub Pages.
  renderStrategy: "full-static",
  topNav: [{ text: "GitHub", link: "https://github.com/peetzweg/ui" }],
  socials: [{ icon: "github", link: "https://github.com/peetzweg/ui" }],
  sidebar: [
    { text: "Overview", link: "/" },
    {
      text: "Primitives",
      items: [
        { text: "MorphSurface", link: "/morph-surface" },
        { text: "MultiStateButton", link: "/multi-state-button" },
        { text: "ScrollStrip", link: "/scroll-strip" },
        { text: "SegmentedControl", link: "/segmented-control" },
        { text: "TactileButton", link: "/tactile-button" },
        { text: "TickTape", link: "/tick-tape" },
        { text: "TimeMachine", link: "/time-machine" },
      ],
    },
    {
      // Opinionated, domain-specific presets over the primitives above.
      text: "Presets",
      items: [
        { text: "TimerSurface", link: "/timer-surface" },
        { text: "TransactionButton", link: "/transaction-button" },
      ],
    },
  ],
})

// The registry's `@/…` imports resolve via a `@` -> repo-root Vite alias,
// injected into Vocs' (configFile:false) dev + build invocations through
// patches/vocs.patch. Vocs exposes no alias hook, and rolldown's native
// tsconfig-paths support only covers `build`, not the dev server.
