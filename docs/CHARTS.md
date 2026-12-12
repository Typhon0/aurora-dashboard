# Charts & Sparklines

Aurora uses Apache ECharts (`echarts` + `echarts-for-react`) configured with the **Canvas renderer** and `animation: false` to stay within the RK3566 17.5 ms kiosk frame budget.

## Components

| Component | Purpose | Location | Notes |
|-----------|---------|----------|-------|
| `ReactECharts` | Default ECharts React wrapper | [`src/components/charts/ECharts.tsx`](../src/components/charts/ECharts.tsx) | Enforces `opts={{ renderer: "canvas" }}` by default cleanly across views and modals. |
| `CanvasAreaChart` | Performant canvas area trend chart | [`src/components/charts/CanvasAreaChart.tsx`](../src/components/charts/CanvasAreaChart.tsx) | Built on `ReactECharts` (`renderer: "canvas"`, `animation: false`, ResizeObserver). |
| `Sparkline` | Tiny inline trend (e.g., sensor value) | [`src/components/charts/Sparkline.tsx`](../src/components/charts/Sparkline.tsx) | Modular `echarts/core` + `CanvasRenderer`, hidden axes, gradient fill. |

## Sparkline Usage

```tsx
import { Sparkline } from '@/components/charts/Sparkline'

const points = Array.from({ length: 48 }, (_, i) => ({
  t: i, // or timestamp
  v: Math.sin(i / 5) * 10 + 42,
}))

<Sparkline data={points} height={50} color="#7dd3fc" />
```

### Props
- `data`: `{ t: number|string; v: number }[]`
- `color`: line color (default blue)
- `gradientFrom` / `gradientTo`: area fill stops
- `smooth`: boolean (default true)
- `showTooltip`: enable axis hover (default true)
- `height`: container height px

## RK3566 Performance Guidelines

- Always render charts with `{ renderer: "canvas" }` — never `renderer: "svg"` or Recharts SVG charts.
- Always set `animation: false` on live or dense datasets to avoid animation frame drops.
- Keep backgrounds transparent; rely on the card surface styling rather than large `backdrop-blur` layers.
- Prefer `sampling: 'lttb'` on dense series to reduce overdraw while preserving peaks and valleys.
- Inside analytical modals, defer heavy chart mount (~150 ms) behind a fixed-size skeleton and isolate scrolling siblings with `[contain:content]`.
