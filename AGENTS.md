# Aurora Dashboard — Agent Instructions

## Performance Budget — RK3566 Tablet

This dashboard targets a **1920×1080 @ 57 Hz** wall-mounted kiosk tablet powered by a **Rockchip RK3566** (4× ARM Cortex-A55, Mali-G52 GPU, Android 11 WebView Chromium 158). Frame budget is **17.5 ms**.

Every new view, modal, card, or chart MUST respect these rules while preserving the dark **Apple Pro Glass** aesthetic (crisp contrast, 1px luminous borders, subtle top specular highlights, depth):

1. **Zero `backdrop-blur` on full-screen overlays or animated layers**
   - `DialogOverlay`, `SheetOverlay`, `DrawerOverlay`, and toast notifications must use a solid semi-transparent scrim (`bg-black/70` or `rgba(24, 24, 27, 0.92)`) animated on `opacity` only.
   - Under `html[data-perf="on"]` (automatically enabled on ≤4 cores / ≤4 GB RAM by `src/lib/performance-profile.ts`), `backdrop-filter` is disabled globally and compensated by dark specular glass styling (`rgba(24, 24, 28, 0.9)`, 1px `rgba(255,255,255,0.14)` border, `inset 0 1px 0 rgba(255,255,255,0.18)` highlight).
   - Never use large CSS `blur-[80px]` / `blur-[120px]` ambient layers; use static CSS `radial-gradient(...)` backgrounds instead (zero offscreen GPU blur pass).

2. **Canvas mandatory for dense charts**
   - Use `ReactECharts` (`src/components/charts/ECharts.tsx`) or `CanvasAreaChart` (`src/components/charts/CanvasAreaChart.tsx`) configured with `{ renderer: "canvas" }` and `animation: false`.
   - Do NOT introduce new Recharts SVG charts (`recharts`) in cards or analytical modals.
   - For custom SVG diagrams (e.g. Sankey), keep geometry static between refreshes and only animate `opacity` on interaction (`transition-opacity duration-150`).

3. **Modals, Sheets & Drawers**
   - Always keep `shouldScaleBackground={false}` on `vaul` Drawers (`src/components/ui/drawer.tsx`).
   - Always prevent focus reflows on touch kiosks with `onOpenAutoFocus={(e) => e.preventDefault()}` and `onCloseAutoFocus={(e) => e.preventDefault()}`.
   - Use GPU-only CSS transitions (`.aurora-overlay`, `.aurora-panel`, `.aurora-fade-panel` — 120–140 ms `transform: translate3d(...)` and `opacity`). Avoid `framer-motion` / `motion` layout or spring animations on full-screen modals.
   - Defer heavy charts inside modals by ~150 ms (`setTimeout` + `requestAnimationFrame`) behind fixed-size skeletons to prevent click-to-open stalls and layout shifts.

4. **Home Assistant State & Scroll Isolation**
   - Consume entities granularly via `useEntity(entityId)` and wrap grid cards in `React.memo` so background cards never re-render when opening modals or updating unrelated entities.
   - Never subscribe to the full `state.entities` dictionary directly in a render hook without a domain-scoped primitive selector (see `src/hooks/useEntitiesByDomain.ts`).
   - Add `[contain:content]` and `will-change-[scroll-position]` to scrollable lists/tables inside analytical views so scrolling does not repaint sibling charts.
   - Reserve infinite CSS animations (`animate-pulse`, `animate-ping`, `animate-spin`) for critical live states (triggered alarm, active fan); do not use them decoratively.

## Preview Server

`pnpm preview` builds, then serves `dist` on port 3500 (`strictPort`). It serves built files only, so a live instance keeps serving the previous bundle:

- **Restart the preview after every change** to `src/`, `index.html`, `vite.config.ts` or the build scripts, before reviewing anything in it. Editing a file is not enough.
- Stop the old process first: Vite refuses a second preview for the same project (`Found another Vite preview process for this project`), and a rebuild alone leaves the old server running. `pkill -f "vite\.js preview"` stops the node process that holds the port (the `sh -c vite preview` wrapper goes with it); then `pnpm preview` again.
- Confirm what it actually serves before trusting a visual check: `curl -s http://localhost:3500/ | grep -o 'assets/index-[^"]*\.js'` must match `ls dist/assets/index-*.js`.
