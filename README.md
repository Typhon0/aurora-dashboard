# Aurora Dashboard

Modern Home Assistant dashboard built with React + TypeScript + Vite, Tailwind, shadcn/ui components and a glassmorphic design system.

## Card Parity Matrix

The goal is to reach (and then exceed) feature parity with the prior `ha-component-kit` entity coverage. Below is the current snapshot.

Legend:
- ✅ Present (implemented)
- 🔧 Present + Enhanced (notable UX/visual upgrades vs baseline)
- 🆕 Placeholder (scaffolded; minimal functionality; earmarked for enhancement)
- ⏳ Planned (not yet created)

| Domain / Card | Status | Notes |
|---------------|--------|-------|
| Alarm | ✅ | Alert integration for arming/pending states |
| Area | ✅ | Room aggregate layout |
| Button | ✅ | Stateless service trigger |
| Calendar | ✅ | Basic agenda (enhancements pending) |
| Camera | ✅ | Live still / stream placeholder |
| Climate (Thermostat) | 🔧 | Dial control potential integration forthcoming |
| Cover | ✅ | Open / close positioning planned later |
| Entities (list) | ✅ | Group expansion planned |
| Fab (floating actions) | ✅ | Action clustering |
| Family / Presence | ✅ | Aggregated people entities |
| Fan | ✅ | Speed control enhancement pending |
| Garbage Collection | ✅ | Custom integration support |
| Light | 🔧 | Brightness + color presets + glass actions bar |
| Lock | ✅ | State + action feedback |
| Media Player | 🔧 | Rich transport controls plan (queue, artwork effects) |
| Number / Input Number | ✅ | Direct value editing |
| Picture | ✅ | Static / dynamic media |
| Scene | ✅ | Stateless activation |
| Select / Input Select | ✅ | Options selector |
| Sensor (generic) | ✅ | Base sensor presentation |
| Sidebar | ✅ | Navigation / contextual info |
| Time / Input Datetime | ✅ | Basic time display (editing later) |
| Timer | ✅ | Countdown handling placeholders |
| Trigger (automation) | ✅ | Manual automation trigger |
| Vacuum | ✅ | State + basic command shell |
| Weather | ✅ | Current conditions |
| Switch | 🆕 | Toggle placeholder (service wired) |
| Binary Sensor | 🆕 | Active/inactive visual semantics |
| Gauge (generic numeric) | 🆕 | Threshold styling + progress bar |
| Energy / Power Flow | ⏳ | Planned composite (gauges + spark lines) |
| History / Trend Graph | ⏳ | Planned mini time-series w/ sparkline |
| Map / Device Tracker | ⏳ | Planned (leaflet / maplibre evaluation) |
| Battery Summary | ⏳ | Planned aggregated low-battery list |

### Enhancement Backlog (Post-Parity)

- Light Card: radial color wheel + temperature slider with dial-based fine adjust
- Climate Card: integrate `ControlDial` for setpoint + dual setpoint mode, animated gradient based on delta
- Fan Card: multi-speed + oscillation toggle + haptic tick for speed steps
- Media Player: queue panel slide-in, blurred album art backdrop, progress scrub with momentum
- Gauge Card: arc radial variant + gradient fill + alert pulse above threshold
- History/Trend: GPU-accelerated tiny sparkline (canvas) with live streaming window
- Energy Card: stacked bars + consumption vs production delta glow
- Vacuum Card: map overlay & zone quick actions
- Binary Sensor: animated attention ping when state becomes active
- Global: adaptive glass (dark/light dynamic tinting using perceptual contrast of dominant entity color)
- Accessibility: motion-reduced variant removing heavy blurs, prefer solid subtle surfaces
- Performance: virtualization for large Entities list & skeleton shimmer on load

Have another domain or integration you want surfaced? Open an issue or PR with entity examples.

- Glassmorphism card system with layered gradients & blur
- Light / Dark / System theme switch (persisted)
- Design tokens via CSS variables + Tailwind
- Extensible card variants (CVA)
- Ready for additional semantic color scales

## Theming & Glassmorphism

This dashboard extends shadcn/ui tokens with a reusable glass surface layer.

### Tokens

Core colors (`background`, `foreground`, `card`, `popover`, `border`, `primary`, etc.) live as CSS custom properties in `:root` and `.dark` inside `src/styles/globals.css`, and Tailwind v4 maps them in its `@theme inline` block (`--color-background: var(--background)`), so utilities like `bg-background` resolve without a JS config.

### Glass Surface Utility

Class: `.surface-glass`

Provides:

- Adaptive translucent gradient (dark / light)
- Backdrop blur + saturation
- Layered soft shadows + hover elevation
- Radial highlight accents via pseudo-element

Applied automatically by the default `Card` variant (`glass`). Override variant as needed:

```tsx
<Card variant="default">Default (solid)</Card>
<Card variant="glass">Glass</Card>
<Card variant="subtle">Subtle</Card>
```

### Theme Switching

Uses `next-themes` for `light | dark | system`.

- Provider: `src/components/providers/ThemeProvider.tsx` (mounted in `AppProviders.tsx`)
- Toggle: `src/components/ui/theme-toggle.tsx` (placed in the `Dashboard` header)

Programmatic control:

```tsx
import { useTheme } from 'next-themes'
const { theme, setTheme } = useTheme()
setTheme('light') // or 'dark' | 'system'
```

### Adding a Card Variant

Edit `src/components/ui/card.tsx` `cardVariants` and add a key under `variant`:

```ts
gradient: 'relative overflow-hidden border bg-gradient-to-br from-aurora-500/30 to-aurora-700/30 backdrop-blur-md'
```

Then use:

```tsx
<Card variant="gradient" />
```

### Migration Note

Old class `aurora-glass` deprecated → replaced by `.surface-glass` (utility) + `Card` `glass` variant.

### Quick Customization Cheatsheet

- Blur strength: tweak `backdrop-filter` in `.surface-glass`
- Corner radius: change `--radius` in `:root`
- Elevation: adjust `--glass-shadow` & `--glass-shadow-hover`
- Accent hue: extend Tailwind `colors` and reference new tokens

### Extending Semantic Colors

Add new tokens in `:root` / `.dark`, then expose them in the `@theme inline` block of `src/styles/globals.css` (`--color-your-token: var(--your-token)`). Reference the token with `bg-your-token`.

---

## Development

Install deps (pnpm is the only supported package manager):

```bash
pnpm install
```

Run the dev server (reads `VITE_HA_URL` / `VITE_HA_TOKEN` from `.env` and
serves them as `/config.js`):

```bash
pnpm dev
```

### Demo Mode (Offline Mock Home Assistant)

The demo is a separate entry point, `demo.html`, so the production bundle
never contains the fake connection or the demo dashboard.

```bash
pnpm demo
```

- `src/demo/entry.tsx` mounts `ThemeProvider` → `HassConnectFake` →
  `DemoDashboard`, plus the shared toaster
- `src/demo/HassConnectFake.tsx` seeds the store from `src/mocks/` and lets
  `useDemoEntityTicker` drift a few values so the UI looks alive
- No network calls to a real Home Assistant instance are made
- `pnpm build` runs `scripts/assert-no-demo-bundle.mjs`, which fails if a
  `DemoDashboard-*` or `HassConnectFake-*` chunk reaches `dist/assets`

Adding / adjusting demo entities:

- Source for fake entities lives in `src/mocks/mockEntities.ts`
- Update or extend mocks there; restart the dev server to reflect changes

Limitations / placeholders:

- Some placeholder entity ids in `DemoDashboard.tsx` are not present in the
  fake set; those cards show their fallback state
- Service side effects are simulated in-memory only

### Connecting to Home Assistant

Credentials are resolved at runtime from `/config.js`, never baked into the
image or the bundle.

Dev: put these in `.env` (git-ignored) and run `pnpm dev`.

```bash
VITE_HA_URL=https://your-ha-instance
VITE_HA_TOKEN=LONG_LIVED_ACCESS_TOKEN
```

Production:

```bash
docker build -t aurora-dashboard .
docker run -d -p 8080:80 \
  -e HA_URL=https://your-ha-instance \
  -e HA_TOKEN=LONG_LIVED_ACCESS_TOKEN \
  aurora-dashboard
```

The nginx entrypoint writes `/config.js` from those variables at container
start; see `SECURITY.md` for the threat model.

Checks and build:

```bash
pnpm typecheck   # tsc -b --noEmit
pnpm check       # biome check src/ vite.config.ts vitest.config.ts
pnpm test        # vitest run
pnpm build       # typecheck + vite build + demo-chunk guard
pnpm preview     # build, then serve dist on :3500 like the kiosk
```

## Appendix: Vite Template Notes

The original Vite React template notes are retained for reference.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) – Babel Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) – SWC Fast Refresh

### ESLint (Type-Aware) Example

```js
export default tseslint.config([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
])
```

### Optional React Lint Plugins

```js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default tseslint.config([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      reactX.configs['recommended-typescript'],
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
])
```
