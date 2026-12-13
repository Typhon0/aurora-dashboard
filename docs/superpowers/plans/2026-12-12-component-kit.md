# Component Kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the gap between the current room dashboard and the reference tablet layout by building a small reusable component kit, then composing the missing views from it. No component is written for one card only.

**Architecture:** One primitive layer (`src/components/aurora/primitives/`) plus four pure libraries (`entityIcon`, `stateLabels`, `metrics`, `elapsed`) and one shared hook (`useLongPress`). Every card becomes a composition of the primitives, every card type is declared in `CARD_REGISTRY` so the Add dialog, storage normalisation and the seeder pick it up for free, and every rule that can be pure lives under `src/lib/` with its own test.

**Tech Stack:** React 19, TypeScript 7, Vite 8 (Rolldown), Vitest 5, Testing Library 16, Biome 2, pnpm 10, Node 22. No new runtime dependencies.

**Spec:** the gap analysis of 2026-12-12 (component table in the conversation log); each task cites the row it closes.

## Global Constraints

- Frame budget **17.5 ms** on RK3566 (4× Cortex-A55, Mali-G52, 1080p). No new `backdrop-blur`, no new animation loops, no `requestAnimationFrame` per tile. Rings and strips are static SVG/CSS; charts stay `renderer: "canvas"` with `animation: false`.
- **No new runtime dependencies.**
- Style is fixed by `biome.json`: tabs, double quotes, organize imports on save. `pnpm check` must report 0 errors.
- UI copy stays English (existing French room names and subtitles are data, not copy). A French state vocabulary is a separate, opt-in decision — Task 9.
- Every task ends with `pnpm typecheck && pnpm check && pnpm test` green. Tasks touching registry, storage or the seed also end with `pnpm build` and a `pnpm preview` smoke check.
- One commit per task, `feat:` / `refactor:` / `fix:` prefix.
- Cards must render without throwing when their entity disappears (`useEntity(..., { returnNullIfNotFound: true })`, explicit empty state).

## Component map

| Gap (reference element) | Primitive built here | Card that composes it | Task |
| :-- | :-- | :-- | :-- |
| Room title + subtitle + status line + chevron | `SectionHeader` | `AuroraAreaCard` | 1, 3 |
| Tile: icon, label, state, active surface | `Tile`, `IconBadge`, `EntityIcon` | `AuroraAreaCard` tiles | 1, 2 |
| Ring gauge inside a tile (17.7 °C, 44 °C) | `RingGauge`, `metricRange` | `AuroraAreaCard` tiles | 1, 2 |
| Person tile with photo and "19h" badge | `Tile`, `elapsed` | `AuroraAreaCard` tiles | 2 |
| Status chips (tariff, lock, alarm) | `Chip` | new `status_list` card | 4 |
| Footer pills (Retour / Absence / Tablette) | `Chip`, `useLongPress` | new `actions` card | 5 |
| Weather details, sunrise/sunset, hourly + daily strips | `WeatherStrip`, `SunTimes` | `AuroraWeatherCard` (dashboard variant) | 6 |
| Media app logos | `brandIcon` | `AuroraMediaPlayerCard` | 7 |
| Named-area layout with a pinned sidebar | none (layout engine) | `Dashboard` shell | 8 (decision) |
| French state words (Éteint, En veille) | `stateLabels` with locale | every tile | 9 (decision) |

## Review Focus

1. **Reuse over duplication:** a primitive may not import a card, and no card may re-implement icon, state or duration logic inline. If a rule is needed twice, it moves to `src/lib/`.
2. **Registry-driven:** new card types must appear in the Add dialog, survive `normalizeCards`, and be accepted by `normalizeLayout` without touching call sites.
3. **Old stored state:** cards saved before these fields existed must still load; unknown fields are dropped, missing ones fall back to the old rendering.
4. **No fabricated data:** every ring, strip and badge is derived from an entity attribute or `last_changed`; no `Math.random`.
5. **Cheap in the frame:** SVG ring is one element, strips are plain flex rows, long-press is a timer with cleanup.

---

### Task 1: Primitive layer and pure libraries

Foundation for everything else. Nothing user-visible except the refactor in Task 2.

**Files:**
- Create: `src/lib/entityIcon.ts`
- Create: `src/lib/stateLabels.ts`
- Create: `src/lib/metrics.ts`
- Create: `src/lib/elapsed.ts`
- Create: `src/hooks/useLongPress.ts`
- Create: `src/components/aurora/primitives/IconBadge.tsx`
- Create: `src/components/aurora/primitives/Tile.tsx`
- Create: `src/components/aurora/primitives/SectionHeader.tsx`
- Create: `src/components/aurora/primitives/Chip.tsx`
- Create: `src/components/aurora/primitives/RingGauge.tsx`
- Create: `src/components/aurora/primitives/WeatherStrip.tsx`
- Create: `src/components/aurora/primitives/SunTimes.tsx`
- Create: `src/test/primitives.test.ts` (pure libs + ring + header)
- Create: `src/test/primitive-components.test.tsx` (Tile, Chip, strips)

**Interfaces:**
- `entityIcon(entityId: string, deviceClass?: string): LucideIcon` — the single domain/class → icon map, replacing the inline maps in `AuroraAreaCard`, `AuroraMediaPlayerCard`, `AuroraFamilyCard`.
- `labelFor(entity: { state: string; entity_id: string; attributes: Record<string, unknown> }): string` — one state vocabulary (On/Off/Open/Closed/Detected/Clear/Offline/Run/Running/Activate/Idle/`—`).
- `metricRange(deviceClass?: string): { min: number; max: number } | null` and `formatMetric(value: number, unit?: string): string`.
- `formatElapsed(fromIso: string, now: number): string` → `"19h"`, `"4j"`, `""`.
- `useLongPress({ onLongPress, delayMs? }): { handlers, pressed }` — extracted from `AuroraButtonCard` and `AuroraFamilyCard`, with timer cleanup on unmount.
- `<Tile icon label value active? disabled? onClick? ring?>` — the wall tile, one focusable `<button>`, no layout thrash.
- `<IconBadge icon tone="active" | "muted" | "offline" size="sm" | "md" />`
- `<SectionHeader title subtitle? status? onOpen? />` — chevron only when `onOpen` is set.
- `<Chip icon label value tone? onClick? onLongPress? />`
- `<RingGauge value fraction? size={44|28} label />` — SVG `stroke-dasharray`, no animation.
- `<WeatherStrip items={{ key, label, icon, primary, secondary? }[]} />`
- `<SunTimes sunrise sunset />`

- [ ] **Step 1: Write the failing tests**

`src/test/primitives.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { entityIcon } from "@/lib/entityIcon";
import { formatElapsed } from "@/lib/elapsed";
import { formatMetric, metricRange } from "@/lib/metrics";
import { labelFor } from "@/lib/stateLabels";

describe("entityIcon", () => {
	it("maps domains and device classes to one icon source", () => {
		expect(entityIcon("light.a")).toBe(entityIcon("light.b"));
		expect(entityIcon("sensor.t", "temperature")).not.toBe(
			entityIcon("sensor.h", "humidity"),
		);
		expect(entityIcon("water_heater.tank")).toBeDefined();
	});
});

describe("labelFor", () => {
	it("reads binary classes physically and hides raw states", () => {
		expect(
			labelFor({
				entity_id: "binary_sensor.door",
				state: "on",
				attributes: { device_class: "door" },
			}),
		).toBe("Open");
		expect(
			labelFor({
				entity_id: "light.x",
				state: "unavailable",
				attributes: {},
			}),
		).toBe("Offline");
		expect(
			labelFor({ entity_id: "timer.t", state: "active", attributes: {} }),
		).toBe("Running");
	});
});

describe("metrics", () => {
	it("bounds a ring by device class", () => {
		expect(metricRange("temperature")).toEqual({ min: 5, max: 30 });
		expect(metricRange("humidity")).toEqual({ min: 0, max: 100 });
		expect(metricRange(undefined)).toBeNull();
	});

	it("formats a value with its unit", () => {
		expect(formatMetric(21.44, "°C")).toBe("21.4°C");
		expect(formatMetric(0, "W")).toBe("0W");
	});
});

describe("formatElapsed", () => {
	const now = new Date("2026-12-12T12:00:00Z").getTime();
	it("counts hours then days", () => {
		expect(formatElapsed("2026-12-11T17:00:00Z", now)).toBe("19h");
		expect(formatElapsed("2026-12-09T12:00:00Z", now)).toBe("3j");
		expect(formatElapsed("", now)).toBe("");
	});
});
```

- [ ] **Step 2: Run the tests, see them fail**

Run: `pnpm vitest run src/test/primitives.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement the libraries**

- `stateLabels`: explicit `switch` per domain (`script`, `scene`, `timer`) then device-class vocabulary, then `on`/`off`, then the raw state; `unavailable` → `Offline`, `unknown` → `—`.
- `metrics`: `RANGES` keyed by device class (`temperature 5..30`, `humidity 0..100`, `battery 0..100`, `power 0..3000`, `co2 400..2000`, `pm25 0..100`), `formatMetric` rounds to one decimal and strips `.0`.
- `elapsed`: `formatElapsed` returns `""` for empty/invalid, `Nh` under 24h, `Nj` beyond.
- `useLongPress`: pointer down starts a timer, pointer up/leave/cancel clears, unmount clears; exposes `pressed` for the scale animation used by family/button cards.
- `RingGauge`: `<svg viewBox="0 0 44 44">` with two `<circle>`s, `strokeDasharray` and `strokeDashoffset` computed from `fraction` clamped to 0..1; `prefers-reduced-motion` has no effect because nothing animates.
- `Tile`: button with `IconBadge` top-left, label/state bottom-left, optional `RingGauge` bottom-right; `aria-label={`${label} ${value}`}`.

- [ ] **Step 4: Write the component tests**

`src/test/primitive-components.test.tsx`: render `Tile` with and without ring, assert `aria-label`, the value text and that `onClick` fires; render `SectionHeader` with `status` and without `onOpen` (no chevron); render `WeatherStrip` with three items; render `Chip` and assert long-press fires only after the delay using fake timers.

- [ ] **Step 5: Run both suites green**

Run: `pnpm vitest run src/test/primitives.test.ts src/test/primitive-components.test.tsx`
Expected: PASS.

- [ ] **Step 6: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test
git add src/lib src/hooks src/components/aurora/primitives src/test/primitives.test.ts src/test/primitive-components.test.tsx
git commit -m "feat: add the aurora primitives and their pure helpers"
```

---

### Task 2: Rebuild the room card on the primitives

Closes the tile, ring, person and active-surface rows. Behaviour of the existing card is preserved; the internals are replaced.

**Files:**
- Modify: `src/components/aurora/AuroraAreaCard.tsx`
- Modify: `src/test/room-card.test.tsx`
- Create: `src/test/room-card-tiles.test.tsx`

**Interfaces:**
- Consumes: `Tile`, `IconBadge`, `RingGauge`, `entityIcon`, `labelFor`, `metricRange`, `formatElapsed`, `useLongPress`.
- Produces: no new public API; `AuroraAreaCard` keeps `{ title, subtitle?, entityIds, className }`.

- [ ] **Step 1: Write the failing tests**

`src/test/room-card-tiles.test.tsx`:

```tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { renderAurora } from "./utils/renderAurora";

describe("room tiles", () => {
	it("draws a ring for a numeric sensor and a photo for a person", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["sensor.salon_temp", "person.emma"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "sensor.salon_temp",
						state: "21.4",
						attributes: {
							friendly_name: "Température",
							device_class: "temperature",
							unit_of_measurement: "°C",
						},
					},
					{
						entity_id: "person.emma",
						state: "home",
						last_changed: "2026-12-11T17:00:00Z",
						attributes: {
							friendly_name: "Emma",
							entity_picture: "/emma.jpg",
						},
					},
				],
			},
		);

		expect(screen.getByText("21.4°C")).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Emma" })).toHaveAttribute(
			"src",
			"/emma.jpg",
		);
		expect(screen.getByLabelText(/Température 21.4°C/)).toBeInTheDocument();
	});
});
```

- [ ] **Step 2: Run it, see it fail**

Run: `pnpm vitest run src/test/room-card-tiles.test.tsx`
Expected: FAIL — no image, no ring label.

- [ ] **Step 3: Replace the internals**

Delete `tileIcon`, `describeState`, `ICONS` and the local service calls from `AuroraAreaCard`; build each tile as `<Tile>` with:
- `entity_picture` present → photo (rounded), else `IconBadge` with `entityIcon`.
- numeric state with unit → `RingGauge` with `metricRange(device_class)` and a fallback of `{ min: 0, max: Math.max(value * 2, 1) }` when the class has no range.
- person → elapsed badge from `last_changed` via `formatElapsed`.
- `active` when the state belongs to the active vocabulary; `disabled` when `unavailable`/`unknown`.
- action: scene → `scene.turn_on`, script → `script.turn_on`, everything else actionable → `homeassistant.toggle`.

- [ ] **Step 4: Keep the existing room tests green**

Update `src/test/room-card.test.tsx` only where the DOM changed (label now comes from `labelFor`, tiles are `Tile`); the offline and toggle assertions must still pass unchanged.

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add src/components/aurora/AuroraAreaCard.tsx src/test/room-card.test.tsx src/test/room-card-tiles.test.tsx
git commit -m "refactor: build the room tiles from the primitives"
```

---

### Task 3: Room status line and room sheet

Closes the "Consigne 19 °C • jusqu'à 00:00" row and gives the chevron somewhere to go.

**Files:**
- Create: `src/components/aurora/AuroraRoomSheet.tsx`
- Modify: `src/lib/cardRegistry.ts` (`CardConfig` gains `statusEntityId?`, `targetEntityId?`)
- Modify: `src/lib/dashboardStorage.ts` (`normalizeCards` keeps both)
- Modify: `src/components/aurora/AuroraAreaCard.tsx` (`subtitle` becomes a composed status line)
- Modify: `src/views/Dashboard.tsx` (pass the new fields)
- Modify: `src/test/dashboardStorage.test.ts`, `src/test/room-card.test.tsx`

**Interfaces:**
- `describeRoomStatus(scheduleState: string, targetState: string, targetUnit?: string): string` in `src/lib/roomStatus.ts` → `"Consigne 19°C • planning actif"` when the schedule is on, `"Consigne 19°C • planning éco"` when it is off. The target stays visible in both cases: hiding 19°C behind "éco" loses the number the room is actually being held at. Pure, tested.
- `<AuroraRoomSheet open onOpenChange title subtitle? status? entityIds />` — a dialog that renders the same `RoomTile` grid as the section, larger. It adds nothing the section does not show: no history rows, because the sheet has no data source the card does not already have.

- [ ] **Step 1: Failing test for the pure composer**

```ts
import { describeRoomStatus } from "@/lib/roomStatus";

expect(describeRoomStatus("on", "19", "°C")).toBe("Consigne 19°C • planning actif");
expect(describeRoomStatus("off", "19", "°C")).toBe("Consigne 19°C • planning éco");
expect(describeRoomStatus("", "", undefined)).toBe("");
```

- [ ] **Step 2: Failing test for the sheet**

Render `AuroraAreaCard` with `statusEntityId` + `targetEntityId` pointing at a `schedule.*` and a `sensor.*`; assert the status line appears in the header and `onOpen` opens a dialog titled with the room name.

- [ ] **Step 3: Implement, then re-run**

`normalizeCards` keeps `statusEntityId` and `targetEntityId` only when strings; older cards simply have no status line.

- [ ] **Step 4: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git commit -m "feat: show a room's heating status and open a room sheet"
```

---

### Task 4: Status list card

Closes the sidebar chips row. New card type, so the Add dialog and seeder get it automatically.

**Files:**
- Create: `src/components/aurora/AuroraStatusListCard.tsx`
- Modify: `src/lib/cardRegistry.ts` (`status_list`: domain `"*"`, `selectionMode: "multi"`, `defaultSize: "feature"`)
- Modify: `src/views/Dashboard.tsx` (case)
- Create: `src/test/status-list-card.test.tsx`, extend `src/test/card-registry.test.tsx`

**Interfaces:**
- `CardType` gains `"status_list"`.
- `<AuroraStatusListCard entityIds title? />` → a column of `Chip`s: icon from `entityIcon`, label from `friendly_name`, value from `labelFor`; tone `active` for unlocked/alarm-disarmed/cheap-tariff.

- [ ] **Step 1: Failing test** — three chips, one of them an unavailable entity rendered as `Offline`, and the card is selectable in `AddCardDialog`.
- [ ] **Step 2: Implement, re-run.**
- [ ] **Step 3: Gate and commit** — `feat: add a status list card for chips`.

---

### Task 5: Action bar card

Closes the footer pills row.

**Files:**
- Create: `src/components/aurora/AuroraActionBarCard.tsx`
- Modify: `src/lib/cardRegistry.ts` (`actions`: domain `["script", "scene", "button", "input_button"]`, `selectionMode: "multi"`, `defaultSize: "feature"`)
- Modify: `src/views/Dashboard.tsx`
- Create: `src/test/action-bar-card.test.tsx`

**Interfaces:**
- `CardType` gains `"actions"`.
- `<AuroraActionBarCard entityIds />` → flex row of `Chip`s; tap calls `script.turn_on` / `scene.turn_on`, long-press reveals `last_triggered` under the pill. The reference's hold-to-confirm semantics are deliberately not copied: a kiosk that arms "Absence" on a long press is a safety decision, not a layout one — out of scope until asked for.

- [ ] **Step 1: Failing test** — a script chip calls `script.turn_on` on click; a scene chip calls `scene.turn_on`; unavailable entities render disabled.
- [ ] **Step 2: Implement, re-run.**
- [ ] **Step 3: Gate and commit** — `feat: add an action bar card for scripts and scenes`.

---

### Task 6: Weather details and strips

Closes the weather panel row: apparent temperature, high/low, sunrise/sunset, hourly and daily strips. No new card type — the existing card gains a `panel` variant on the primitives.

**Files:**
- Modify: `src/components/aurora/AuroraWeatherCard.tsx` (dashboard variant)
- Create: `src/test/weather-panel.test.tsx`
- Modify: `src/test/no-fabricated-data.test.tsx` if it scans this file

**Interfaces:**
- Consumes: `WeatherStrip`, `SunTimes`.
- `buildForecastStrips(forecast: { datetime: string; temperature?: number; templow?: number; condition?: string }[], hours = 6): { hourly: StripItem[]; daily: StripItem[] }` in `src/lib/weather.ts` — pure, tested with a fixture, never invents a value when the forecast is missing. Each half is only meaningful for a forecast of its cadence (hourly list → `hourly`, daily list → `daily`, today skipped), so the weather card calls it once per forecast subscription. `weatherIcon(condition)` lives beside it so the strips and the card's big icon share one mapping.

- [ ] **Step 1: Failing tests** — `buildForecastStrips` returns 6 hourly and 3 daily items from a fixture, and empty arrays for `[]`; the panel renders sunrise/sunset from `entity.attributes.sunrise` / `sunset` (string or timestamp) and omits them when absent.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Manual check** — `pnpm preview`, weather card at `bigsquare`: strips fit without scrolling at 1080p.
- [ ] **Step 4: Gate and commit** — `feat: add weather strips and sun times`.

---

### Task 7: Media brand icons

Closes the media logo row. One resolver, used by any future card.

**Files:**
- Modify: `src/lib/entityIcon.ts` (`brandIcon(appName?, source?, entityId?)`)
- Modify: `src/components/aurora/AuroraMediaPlayerCard.tsx`
- Modify: `src/test/primitives.test.ts`

**Interfaces:**
- `brandIcon(input: { appName?: string; source?: string; entityId: string }): { label: string; icon: LucideIcon }` — case-insensitive map (`apple tv`, `spotify`, `netflix`, `youtube`, `nest`, `samsung`, `jellyfin`), falls back to `entityIcon`.

- [ ] **Step 1: Failing test** — `brandIcon({ appName: "Spotify", entityId: "media_player.x" })` differs from the generic icon; unknown app falls back.
- [ ] **Step 2: Implement, re-run.**
- [ ] **Step 3: Gate and commit** — `feat: resolve media app icons`.

---

### Task 8 (decision): Named-area layout with a pinned sidebar

The only task that changes the layout engine. **Do not start without an explicit go-ahead** — it touches storage, the seeder and the grid at once.

**Files:**
- Create: `src/lib/zoneLayout.ts` (pure planner: areas → `LayoutItem[]` per breakpoint)
- Modify: `src/lib/dashboardStorage.ts` (`layoutMode: "grid" | "zones"`, `DEFAULT = "grid"`)
- Modify: `src/views/Dashboard.tsx` (choose `GridLayout` or the CSS-grid shell)
- Create: `src/test/zoneLayout.test.ts`

**Interfaces:**
- `planZones(areas: ZoneArea[], breakpoint: "wide" | "medium" | "narrow"): LayoutItem[]` — deterministic, no overlap, sidebar spans its rows.
- Defaults keep the current grid; a stored `layoutMode` of `"grid"` renders exactly today's dashboard.

- [ ] **Step 1: Failing test** — three breakpoints produce non-overlapping rectangles and a sidebar spanning all rows; an unknown breakpoint falls back to `wide`.
- [ ] **Step 2: Implement behind the setting, verify both modes.**
- [ ] **Step 3: Gate and commit** — `feat: lay the dashboard out in named zones`.

---

### Task 9 (decision): State vocabulary

Today every state is English. The reference is French. Pick one:

- **A. Keep English** (status quo): no task, no storage change.
- **B. Locale map**: `stateLabels` accepts `locale: "en" | "fr"`; a `stateLocale` setting persists in `localStorage` under `aurora-state-locale`; `labelFor` falls back to English for unknown keys.

If B: add `src/test/state-labels.test.ts` asserting `Éteint/Allumé/Ouvert/Fermé/En veille/Absente`, keep the default `"en"` so no existing test changes, and expose the setting in edit mode only.

---

## Final verification

- [ ] `pnpm typecheck` clean, `pnpm check` 0 errors, `pnpm test` all green (expect ≈ 105 tests after Tasks 1-7).
- [ ] `pnpm build` succeeds and `postbuild` reports no demo chunks.
- [ ] `pnpm preview` at 1080p: each new card renders at its seeded size, no card paints outside its cell, ring gauges do not repaint per value change (React DevTools or a `console.count` in the ring render).
- [ ] Seed on an empty storage: sidebar chips card, action bar, weather panel and room sections all appear; clearing the two `localStorage` keys rebuilds them.
- [ ] `grep -rn "Math.random" src/components/aurora` still matches only the out-of-scope energy view.

## Self-review notes

- Every row of the gap analysis maps to a task or to a decision (layout zones, vocabulary).
- No task adds a dependency; the kit is primitives + pure helpers only.
- Tasks 1-3 rewrite `AuroraAreaCard` once; later tasks only add cards, so the churn stays in one file.
- The risky items are isolated: Task 8 is opt-in and default-off, Task 9 default-preserving.
- Two rows stay deliberately out of scope: popups bound to `!include` files, and the swipeable media carousel — both are Home Assistant constructs with no Aurora equivalent, and the room sheet plus the media card cover their use.
