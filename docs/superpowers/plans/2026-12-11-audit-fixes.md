# Audit Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close all 16 findings of the 2026-12-11 audit: remove the credential from the image, fix the three wrong-data bugs, gate deploys on tests, delete 5,041 dead lines, and make the demo honest.

**Architecture:** Each fix lands as its own commit with the test that pins it. The two storage problems (card layout, pickup checklist) move into small pure modules under `src/lib/` so they can be tested without mounting the grid or a 3D canvas. The bundle stops carrying the Home Assistant token: the container writes `config.js` at startup, the Vite dev server writes it from `.env`. The demo gets its own HTML entry so production stops emitting demo chunks.

**Tech Stack:** React 19, TypeScript 7, Vite 8 (Rolldown), Vitest 5, Testing Library 16, Biome 2, pnpm 10, Node 22 in Docker, nginx:alpine.

**Spec:** the audit findings in this document's "Findings covered" table; each task cites its finding number.

## Global Constraints

- Frame budget **17.5 ms** on RK3566 (4× Cortex-A55, Mali-G52, 1080p). No new `backdrop-blur`, no new animation loops, charts stay `renderer: "canvas"` with `animation: false`.
- **No new runtime dependencies.** This plan only removes them.
- Style is fixed by `biome.json`: tabs, double quotes, organize imports on save. `pnpm check` must report 0 errors.
- Every task ends with `pnpm typecheck && pnpm check && pnpm test` green. Tasks touching build or deploy also end with `pnpm build`.
- Node 22 / pnpm 10 in CI and Docker; the local machine currently runs Node 26 and pnpm from volta.
- UI copy stays English. Existing French strings are out of scope.
- Commits: one per task, `fix:` / `chore:` / `refactor:` prefix, no author trailer unless the repo already adds one.

## Findings covered

| # | Finding | Task |
| :-- | :--- | :--- |
| 1 | HA token baked into the page and image | 1 |
| 2 | Added cards lose size/position after reload | 2 |
| 3 | "Time since" always 0s on live entities | 3 |
| 4 | Climate and fan inspectors plot invented history | 5 |
| 5 | Demo and real dashboard share the layout key | 2 |
| 6 | Deploys run no tests | 4 |
| 7 | 274 MB of build context | 10 |
| 8 | 47 files / 5,041 lines unreachable, 10 deps | 9 |
| 9 | Color-temp test covers an unused helper | 8 |
| 10 | Family map hides required attribution | 6 |
| 11 | Full-page car view is simulated | 7 |
| 12 | Demo chunks ship in production | 11 |
| 13 | Waste checkmarks reset on reload | 12 |
| 14 | Sensor sparkline redraws per value | 13 |
| 15 | Vite starter title and favicon | 15 |
| 16 | Demo ticker never ticks under StrictMode | 14 |

## Review Focus

1. **Stored state from an older build or the demo** (unknown card type, unknown size such as `"2x1"`, truncated JSON): the dashboard must still boot and drop only the bad entry.
2. **Real entities without `attributes.last_changed`** (all of them): the "time since" label must come from the entity's top-level timestamp.
3. **Container started without `HA_URL`/`HA_TOKEN`** or still passing the old build args: `describeMissingConfig` must return a message, `App` must render it instead of mounting `HassConnect`, and the image must contain no secret.
4. **Add or remove a card outside edit mode, then reload**: the card keeps its size and place.
5. **Any live card calling `Math.random()`**: fabricated data must never reach a user.

---

### Task 1: Move the Home Assistant credential out of the image

Finding 1. The browser still receives the token — that is inherent to talking to HA directly. This task removes it from the built JS and the registry image, and cuts its blast radius.

**Files:**
- Create: `src/lib/runtimeConfig.ts`
- Create: `src/test/runtimeConfig.test.ts`
- Create: `public/config.js`
- Create: `docker-entrypoint.d/40-aurora-config.sh`
- Create: `SECURITY.md`
- Modify: `src/App.tsx:20-27`
- Modify: `index.html` (script tag)
- Modify: `vite.config.ts` (dev middleware)
- Modify: `Dockerfile:11-21`
- Modify: `.github/workflows/deploy.yml:30-45`

**Interfaces:**
- Consumes: nothing.
- Produces: `interface RuntimeConfig { haUrl: string; haToken: string }`; `readRuntimeConfig(runtime?: Partial<RuntimeConfig>): RuntimeConfig` and `describeMissingConfig(config: RuntimeConfig): string | null` in `src/lib/runtimeConfig.ts`; `window.__AURORA_CONFIG__?: Partial<RuntimeConfig>` declaration.

- [ ] **Step 1: Write the failing test**

`src/test/runtimeConfig.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
	describeMissingConfig,
	readRuntimeConfig,
} from "@/lib/runtimeConfig";

describe("readRuntimeConfig", () => {
	it("reads the injected config", () => {
		expect(
			readRuntimeConfig({ haUrl: "http://ha.local", haToken: "t" }),
		).toEqual({ haUrl: "http://ha.local", haToken: "t" });
	});

	it("returns empty strings when nothing was injected", () => {
		expect(readRuntimeConfig(undefined)).toEqual({ haUrl: "", haToken: "" });
		expect(readRuntimeConfig({ haToken: "" })).toEqual({
			haUrl: "",
			haToken: "",
		});
	});
});

describe("describeMissingConfig", () => {
	it("names the missing piece", () => {
		expect(describeMissingConfig({ haUrl: "", haToken: "" })).toBe(
			"Home Assistant URL is not configured",
		);
		expect(
			describeMissingConfig({ haUrl: "http://ha.local", haToken: "" }),
		).toBe("Home Assistant token is not configured");
		expect(
			describeMissingConfig({ haUrl: "http://ha.local", haToken: "t" }),
		).toBeNull();
	});
});
```


- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/runtimeConfig.test.ts`
Expected: FAIL — cannot resolve `@/lib/runtimeConfig`.

- [ ] **Step 3: Implement `src/lib/runtimeConfig.ts`**

```ts
export interface RuntimeConfig {
	haUrl: string;
	haToken: string;
}

declare global {
	interface Window {
		__AURORA_CONFIG__?: Partial<RuntimeConfig>;
	}
}

export function readRuntimeConfig(
	runtime?: Partial<RuntimeConfig>,
): RuntimeConfig {
	return {
		haUrl: runtime?.haUrl || "",
		haToken: runtime?.haToken || "",
	};
}

export function describeMissingConfig(config: RuntimeConfig): string | null {
	if (!config.haUrl) return "Home Assistant URL is not configured";
	if (!config.haToken) return "Home Assistant token is not configured";
	return null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/runtimeConfig.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Wire `App.tsx`, `index.html`, dev server**

In `App.tsx` replace the `env`/`isDemo`/`hassUrl`/`hassToken` block with:

```ts
const runtime = typeof window === "undefined" ? undefined : window.__AURORA_CONFIG__;
const { haUrl: hassUrl, haToken: hassToken } = readRuntimeConfig(runtime);
const configProblem = describeMissingConfig({ haUrl: hassUrl, haToken: hassToken });
```

No `import.meta.env` fallback: dev gets its config from the same `window.__AURORA_CONFIG__` through the middleware below, so no token can be inlined at build time.

In `App`, render `<CenteredMessage title={configProblem} />` instead of `<HassConnect>` when `configProblem` is not null, so a container started without env shows the message instead of mounting the client with an empty URL.

`index.html`: add `<script src="/config.js"></script>` before the module script.

`public/config.js`: `window.__AURORA_CONFIG__ = {};` (prod placeholder, overwritten at container start).

`vite.config.ts`: add a `serve`-only plugin that answers `/config.js` from `loadEnv(server.config.mode, process.cwd(), "")` with `{"haUrl":..., "haToken":...}`, so `pnpm dev` reads `.env` exactly like the container reads its environment.

- [ ] **Step 6: Container writes the config at startup**

`docker-entrypoint.d/40-aurora-config.sh` (mode 755):

```sh
#!/bin/sh
set -e
# shortcut: values are pasted into JSON, so a quote in HA_URL/HA_TOKEN breaks the file; token is a JWT, URL is a plain origin.
cat > /usr/share/nginx/html/config.js <<EOF
window.__AURORA_CONFIG__ = {"haUrl":"${HA_URL}","haToken":"${HA_TOKEN}"};
EOF
```

`Dockerfile`: delete `ARG VITE_HA_URL`, `ARG VITE_HA_TOKEN` and the `ENV VITE_HA_*` block. Add `ENV HA_URL="" HA_TOKEN=""`, `COPY docker-entrypoint.d/ /docker-entrypoint.d/` and `RUN chmod +x /docker-entrypoint.d/40-aurora-config.sh`. The stock nginx entrypoint runs the scripts before starting nginx — no custom `ENTRYPOINT`.

`.github/workflows/deploy.yml`: remove `--build-arg VITE_HA_URL` / `--build-arg VITE_HA_TOKEN` and the `HA_URL`/`HA_TOKEN` build check. Replace the comment with: the image now needs `-e HA_URL=... -e HA_TOKEN=...` at `docker run` time.

- [ ] **Step 7: Prove the bundle carries no secret**

Run:

```bash
VITE_HA_TOKEN=not-a-real-token pnpm build
grep -r "not-a-real-token" dist/ && exit 1 || exit 0
```

Expected: build succeeds, `grep` finds nothing (exit 0).

- [ ] **Step 8: Write the runbook**

`SECURITY.md`: rotate the token that was in the previous image now; create a dedicated **non-admin** Home Assistant user for the tablet; issue a 90-day token; keep the dashboard port reachable from the tablet's network only; document `docker run -e HA_URL -e HA_TOKEN`. State that the browser still holds the token in memory, so HA user scope is the real boundary.

- [ ] **Step 9: Verify the image**

Run:

```bash
docker build -t aurora-audit .
docker run -d --name aurora-smoke -e HA_URL=http://ha.local -e HA_TOKEN=x -p 18080:80 aurora-audit
sleep 2 && curl -s http://localhost:18080/config.js
docker stop aurora-smoke && docker rm aurora-smoke
```

Expected: `window.__AURORA_CONFIG__ = {"haUrl":"http://ha.local","haToken":"x"};`
The stock nginx entrypoint only runs `/docker-entrypoint.d/*.sh` when the command is `nginx`, so overriding the command with `sh -c` skips the config write.

- [ ] **Step 10: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add -A
git commit -m "fix: load HA credentials at container start instead of baking them"
```

---

### Task 2: Persist card placement and separate the layout key

Findings 2 and 5. All layout rules move to one pure module so the add/remove round trip can be tested without React.

**Files:**
- Create: `src/lib/dashboardStorage.ts`
- Create: `src/test/dashboardStorage.test.ts`
- Modify: `src/views/Dashboard.tsx:73-119` (move `CARD_SIZES`, `generateAutoLayout`), `:456-580` (cards, save, layout, add, remove)

**Interfaces:**
- Consumes: `CardConfig`, `CardSize`, `CardType` from `src/lib/cardRegistry.ts`.
- Produces:
  - `CARDS_STORAGE_KEY = "aurora-dashboard-cards-v1"`, `LAYOUT_STORAGE_KEY = "aurora-dashboard-layout-v1"`
  - `CARD_SIZES: Record<CardSize, { w: number; h: number; minW: number; minH: number }>`
  - `generateAutoLayout(cards: Pick<CardConfig, "id" | "size">[], cols?: number): Layout`
  - `placeNewCard(layout: Layout, config: CardConfig): LayoutItem`
  - `interface DashboardState { cards: CardConfig[]; layout: Layout }`
  - `loadDashboard(storage: Pick<Storage, "getItem">): DashboardState`
  - `saveDashboard(storage: Pick<Storage, "setItem">, state: DashboardState): void`
  - `addCardToDashboard(state: DashboardState, config: CardConfig): DashboardState`
  - `removeCardFromDashboard(state: DashboardState, cardId: string): DashboardState`
  - `normalizeCards(raw: unknown): CardConfig[]`

- [ ] **Step 1: Write the failing test**

`src/test/dashboardStorage.test.ts` — fake storage, no jsdom needed:

```ts
import type { CardConfig } from "@/lib/cardRegistry";
import {
	addCardToDashboard,
	LAYOUT_STORAGE_KEY,
	loadDashboard,
	normalizeCards,
	removeCardFromDashboard,
	saveDashboard,
} from "@/lib/dashboardStorage";

const fakeStorage = (init: Record<string, string> = {}) => {
	const map = new Map(Object.entries(init));
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
	};
};

const camera: CardConfig = {
	id: "camera-1",
	type: "camera",
	entityId: "camera.front_door",
	size: "bigsquare",
};

describe("dashboardStorage", () => {
	it("keeps a 2x2 card at 2x2 after a save and reload", () => {
		const storage = fakeStorage();
		const empty = { cards: [], layout: [] };
		const next = addCardToDashboard(empty, camera);
		saveDashboard(storage, next);

		const reloaded = loadDashboard(storage);
		const item = reloaded.layout.find((l) => l.i === "camera-1");
		expect(item).toMatchObject({ w: 2, h: 2 });
		expect(reloaded.cards).toEqual([camera]);
	});

	it("persists removals", () => {
		const storage = fakeStorage();
		saveDashboard(storage, addCardToDashboard({ cards: [], layout: [] }, camera));
		const next = removeCardFromDashboard(loadDashboard(storage), "camera-1");
		saveDashboard(storage, next);
		expect(loadDashboard(storage)).toEqual({ cards: [], layout: [] });
	});

	it("ignores the demo layout key", () => {
		const storage = fakeStorage({
			"aurora-demo-layout-v5-variants": JSON.stringify([
				{ i: "demo-light", x: 0, y: 0, w: 1, h: 1 },
			]),
		});
		expect(loadDashboard(storage).layout).toEqual([]);
		expect(LAYOUT_STORAGE_KEY).not.toBe("aurora-demo-layout-v5-variants");
	});

	it("survives corrupt JSON and unknown sizes/types", () => {
		const storage = fakeStorage({
			"aurora-dashboard-cards-v1": "{not json",
			"aurora-dashboard-layout-v1": "[]",
		});
		expect(() => loadDashboard(storage)).not.toThrow();

		expect(
			normalizeCards([
				{ id: "a", type: "light", entityId: "light.a", size: "2x1" },
				{ id: "b", type: "not_a_card", entityId: "x.y", size: "widget" },
			]),
		).toEqual([
			{ id: "a", type: "light", entityId: "light.a", size: "widget" },
		]);
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/dashboardStorage.test.ts`
Expected: FAIL — cannot resolve `@/lib/dashboardStorage`.

- [ ] **Step 3: Implement `src/lib/dashboardStorage.ts`**

- `normalizeCards`: accept an array; keep entries whose `type` is in `CARD_REGISTRY` and `entityId` is a string; coerce an unknown `size` to `"widget"`; keep `entityIds` / `relatedEntityIds` only when they are string arrays.
- `loadDashboard`: `JSON.parse` both keys inside `try`, default to `[]`; drop layout items whose `i` is not a known card id or whose numbers are missing; append `placeNewCard` for cards without an item; when the result is empty and cards exist, use `generateAutoLayout`.
- `placeNewCard`: `{ i: config.id, x: 0, y: <max of item.y + item.h over the layout, 0 when empty>, ...CARD_SIZES[config.size] }`. A finite `y` matters: `JSON.stringify(Infinity)` writes `null` and the item would be dropped on the next load.
- `addCardToDashboard` / `removeCardFromDashboard`: return the next `{ cards, layout }`; they do not touch storage.
- Keep `generateAutoLayout` byte-for-byte from `Dashboard.tsx:88-119`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/dashboardStorage.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Use it in `Dashboard.tsx`**

Replace the inline `CARD_SIZES`, `generateAutoLayout`, card bootstrap, layout bootstrap, `saveCardsConfig`, `handleAddCard`, `removeCard` with calls to the module. `handleAddCard` becomes:

```ts
const next = addCardToDashboard({ cards: cardsConfig, layout }, config);
setCardsConfig(next.cards);
setLayout(next.layout);
saveDashboard(localStorage, next);
```

`removeCard` does the same through `removeCardFromDashboard`. Delete the local `CARDS_STORAGE_KEY` and `STORAGE_KEY` constants. `DemoDashboard.tsx` keeps its own key untouched.

- [ ] **Step 6: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add src/lib/dashboardStorage.ts src/test/dashboardStorage.test.ts src/views/Dashboard.tsx
git commit -m "fix: persist card layout when adding or removing a card"
```

---

### Task 3: Read `last_changed` from the entity

Finding 3.

**Files:**
- Modify: `src/components/aurora/AuroraBinarySensorCard.tsx:165-172` (fallback object), `:182`
- Test: `src/test/binary-sensor-time.test.tsx`

**Interfaces:**
- Consumes: `renderAurora`, `MockEntityInit` (they already accept a top-level `last_changed`).
- Produces: nothing new.

- [ ] **Step 1: Write the failing test**

```tsx
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuroraBinarySensorCard } from "@/components/aurora/AuroraBinarySensorCard";
import { renderAurora } from "./utils/renderAurora";

describe("binary sensor time since", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("uses the entity timestamp, not attributes", () => {
		vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
		renderAurora(
			<AuroraBinarySensorCard entityId={"binary_sensor.front_door" as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "binary_sensor.front_door",
						state: "off",
						last_changed: "2026-12-11T10:00:00Z",
						attributes: { friendly_name: "Front Door" },
					},
				],
			},
		);
		expect(screen.getByText("2h")).toBeInTheDocument();
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/binary-sensor-time.test.tsx`
Expected: FAIL — text is `0s`.

- [ ] **Step 3: Fix the card**

`const lastChanged = new Date(entity.last_changed || Date.now());` and add `last_changed: new Date().toISOString()` to the fallback object at `:165-172`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/binary-sensor-time.test.tsx`
Expected: PASS.

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test
git add src/components/aurora/AuroraBinarySensorCard.tsx src/test/binary-sensor-time.test.tsx
git commit -m "fix: show binary sensor time since from the entity timestamp"
```

---

### Task 4: Gate deploys on the checks

Finding 6.

**Files:**
- Modify: `.github/workflows/deploy.yml`

**Interfaces:** none.

- [ ] **Step 1: Add the `checks` job and make the build depend on it**

```yaml
jobs:
  checks:
    runs-on: self-hosted
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm typecheck
      - run: pnpm check
      - run: pnpm test

  build-push-trigger:
    needs: checks
```

- [ ] **Step 2: Verify the YAML and the commands it runs**

Run: `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/deploy.yml'))"` then `pnpm typecheck && pnpm check && pnpm test`
Expected: no YAML error; the three local commands pass (they did on 2026-12-11: 57 tests).

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/deploy.yml
git commit -m "ci: run typecheck, lint and tests before deploying"
```

---

### Task 5: Delete the invented history from Climate and Fan

Finding 4. The chart is removed, not redesigned: a real climate history needs attribute history (`current_temperature`), which is a separate feature.

**Files:**
- Modify: `src/components/aurora/AuroraClimateCard.tsx:290-297` and the chart block that consumes `historyData` (`:600-630`)
- Modify: `src/components/aurora/AuroraFanCard.tsx:281-288` and the option that consumes `chartData` (`:485-495`)
- Test: `src/test/no-fabricated-data.test.tsx`

**Interfaces:**
- Consumes: `node:fs`, `node:path`.
- Produces: nothing.

- [ ] **Step 1: Write the failing test**

Canvas values are invisible to the DOM, so this pins the invariant at the source: no live card may invent values.

```ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Only the top-level card files: the energy view is out of scope for this plan.
const cardsDir = "src/components/aurora";

const cardFiles = readdirSync(cardsDir)
	.filter((name) => name.startsWith("Aurora") && name.endsWith(".tsx"))
	.map((name) => join(cardsDir, name));

describe("no fabricated data in live cards", () => {
	it("never calls Math.random from a card", () => {
		const offenders = cardFiles.filter((file) =>
			readFileSync(file, "utf8").includes("Math.random("),
		);
		expect(offenders).toEqual([]);
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/no-fabricated-data.test.tsx`
Expected: FAIL — `AuroraClimateCard.tsx` and `AuroraFanCard.tsx` match.

- [ ] **Step 3: Remove the mock data and the charts**

Delete `historyData` (climate), `chartData` (fan), their chart blocks, the now-unused ECharts import and chart option, the fan `history` tab trigger together with its `TabsContent`, and any heading left without a chart. Keep the rest of each dialog.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/no-fabricated-data.test.tsx`
Expected: PASS (1 test).

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add src/components/aurora/AuroraClimateCard.tsx src/components/aurora/AuroraFanCard.tsx src/test/no-fabricated-data.test.tsx
git commit -m "fix: remove fabricated climate and fan charts"
```

---

### Task 6: Show map attribution

Finding 10.

**Files:**
- Modify: `src/components/aurora/AuroraFamilyCard.tsx:461-467` (map props), inside the overlay under the map

**Interfaces:** none.

- [ ] **Step 1: Change the map**

Remove `attributionControl={false}`. Add a credit line in the map overlay (bottom-right, `pointer-events-none`, `text-[10px] text-white/60`): `© OpenStreetMap contributors © CARTO`.

- [ ] **Step 2: Verify**

Run: `grep -rn "attributionControl={false}" src` → no output.
Manual: `VITE_DEMO=1 pnpm dev`, open a Family card, click the map, confirm the credit is visible and the map tiles still load.

- [ ] **Step 3: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add src/components/aurora/AuroraFamilyCard.tsx
git commit -m "fix: show OpenStreetMap and CARTO attribution on the family map"
```

---

### Task 7: Drive the car view from real entities

Finding 11. Largest task. The 3D scene stays; its numbers and the lock control come from HA.

**Files:**
- Create: `src/lib/vehicle.ts`
- Create: `src/test/vehicle.test.ts`
- Modify: `src/components/aurora/AuroraCarView.tsx:296-330` (props, data, `toggleLock`), and the JSX reads of `carData.*`
- Modify: `src/views/Dashboard.tsx:675-679` (pass the vehicle)
- Test: `src/test/vehicle.test.ts`

**Interfaces:**
- Consumes: `HassEntity` from `home-assistant-js-websocket`, `EntityName` from `@hakit/core`.
- Produces:
  - `interface VehicleSnapshot { batteryPct?: number; rangeKm?: number; charging: boolean; locked?: boolean; interiorTempC?: number; preconditioning: boolean; odometerKm?: number; tyreBar?: { fl?: number; fr?: number; rl?: number; rr?: number }; lockEntityId?: EntityName }`
  - `resolveVehicleSnapshot(entities: Record<string, HassEntity>, primaryEntityId: EntityName, relatedEntityIds?: EntityName[]): VehicleSnapshot`
  - `AuroraCarView` props gain `vehicleEntityId?: EntityName` and `relatedEntityIds?: EntityName[]`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { resolveVehicleSnapshot } from "@/lib/vehicle";

const entities = {
	"lock.car": { entity_id: "lock.car", state: "locked", attributes: {} },
	"sensor.car_battery": { entity_id: "sensor.car_battery", state: "78", attributes: { unit_of_measurement: "%" } },
	"sensor.car_range": { entity_id: "sensor.car_range", state: "420", attributes: {} },
	"binary_sensor.car_charging": { entity_id: "binary_sensor.car_charging", state: "on", attributes: {} },
	"sensor.car_tyre_fl": { entity_id: "sensor.car_tyre_fl", state: "2.4", attributes: {} },
} as never;

describe("resolveVehicleSnapshot", () => {
	it("maps the linked entities by keyword", () => {
		expect(resolveVehicleSnapshot(entities, "lock.car")).toMatchObject({
			lockEntityId: "lock.car",
			locked: true,
			batteryPct: 78,
			rangeKm: 420,
			charging: true,
			tyreBar: { fl: 2.4 },
		});
	});

	it("returns an empty snapshot when nothing is linked", () => {
		expect(resolveVehicleSnapshot({} as never, "lock.car")).toEqual({
			charging: false,
			preconditioning: false,
		});
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/vehicle.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `resolveVehicleSnapshot`**

Candidate ids: `[primaryEntityId, ...(relatedEntityIds ?? [])]`, plus entities whose id contains the primary stem (text before the first `_` after the domain) when no related ids are given. Resolve each field by keyword: `lock` → lock, `battery|soc` → battery, `range|autonom` → range, `charging|charge` → charging, `interior|cabin` → temp, `odometer|mileage` → km, `tyre|tire` + `fl|fr|rl|rr` → pressures. Numbers via `Number.parseFloat`; `charging` is `on|true|charging`; `preconditioning` from a `switch.*` with `precondition` in the id. Never throw on missing entities.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/vehicle.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Use it in the view**

`AuroraCarView` reads `useStore((s) => s.entities)` once, builds `const snapshot = resolveVehicleSnapshot(entities, vehicleEntityId, relatedEntityIds)` (guard when `vehicleEntityId` is undefined), and replaces every `carData.*` read. `toggleLock` calls `useService("lock")` with `{ target: snapshot.lockEntityId }` and `lock.unlock` / `lock.lock`; if there is no lock entity the button is disabled. When `vehicleEntityId` is missing, render a centered "No vehicle linked. Add a Vehicle card first." panel instead of numbers.

- [ ] **Step 6: Pass the vehicle from the dashboard**

```tsx
const vehicleCard = cardsConfig.find((c) => c.type === "car");
...
<AuroraCarView
	onClose={() => setView("dashboard")}
	vehicleEntityId={vehicleCard?.entityId as EntityName | undefined}
	relatedEntityIds={vehicleCard?.relatedEntityIds as EntityName[] | undefined}
/>
```

- [ ] **Step 7: Manual check in demo, then gate and commit**

Run `VITE_DEMO=1 pnpm dev`, open "My Car": read battery/range from the demo entities, tap Lock and see the state follow the service result. Then:

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add src/lib/vehicle.ts src/test/vehicle.test.ts src/components/aurora/AuroraCarView.tsx src/views/Dashboard.tsx
git commit -m "feat: drive the car view from Home Assistant entities"
```

---

### Task 8: One source for light capabilities

Finding 9. The card keeps its behavior and starts using the tested helper; its inline copy goes away.

**Files:**
- Modify: `src/components/aurora/AuroraLightCard.tsx:70-124`
- Test: `src/test/light-card.test.tsx`

**Interfaces:**
- Consumes: `getLightCapabilities(entity)` from `src/lib/lightCapabilities.ts` (already returns `{ hasColor, hasColorTemp, minKelvin?, maxKelvin?, ... }`).
- Produces: nothing.

- [ ] **Step 1: Write the failing test**

```tsx
import { describe, expect, it, vi } from "vitest";
import { AuroraLightCard } from "@/components/aurora/AuroraLightCard";
import { renderAurora } from "./utils/renderAurora";

const caps = vi.hoisted(() => ({
	getLightCapabilities: vi.fn(() => ({
		hasBrightness: true,
		hasColor: false,
		hasColorTemp: true,
		hasEffects: false,
		minKelvin: 2200,
		maxKelvin: 6000,
	})),
}));
vi.mock("@/lib/lightCapabilities", () => caps);

describe("light card capabilities", () => {
	it("reads capabilities through the shared helper", () => {
		renderAurora(<AuroraLightCard entityId={"light.lamp" as never} />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "light.lamp",
					state: "on",
					attributes: {
						friendly_name: "Lamp",
						brightness: 180,
						supported_color_modes: ["color_temp"],
					},
				},
			],
		});
		expect(caps.getLightCapabilities).toHaveBeenCalled();
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/light-card.test.tsx`
Expected: FAIL — the card never calls the helper, so the mock is unused.

- [ ] **Step 3: Replace the inline logic**

```ts
const caps = getLightCapabilities(entity as unknown as HAEntityLike);
const hasRGB = caps.hasColor;
const hasColorTemp = caps.hasColorTemp;
const minKelvin = caps.minKelvin ?? 2000;
const maxKelvin = caps.maxKelvin ?? 6500;
```

Delete the inline `supported_color_modes` checks and the mired math at `:111-124`. Keep `attrKelvin` and the rest.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/light-card.test.tsx`
Expected: PASS.

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test
git add src/components/aurora/AuroraLightCard.tsx src/test/light-card.test.tsx
git commit -m "refactor: read light capabilities through the shared helper"
```

---

### Task 9: Delete the unreachable code and its dependencies

Finding 8. Run this after Task 8 so `lightCapabilities.ts` is live.

**Files:**
- Delete: every file below.
- Delete: `src/utils/dial.ts`, `src/test/dial.test.ts`, `src/test/overshoot.test.ts`
- Modify: `package.json`, `pnpm-lock.yaml` (via `pnpm install`), `tsconfig.app.json` (`paths`), `vite.config.ts` (redundant aliases)
- Keep: `src/lib/lightCapabilities.ts` and its assertions in `src/test/aurora-upgrade.test.tsx`

- [ ] **Step 1: Delete the files**

```
src/components/shared/            (whole directory, 23 files)
src/components/ui/alert.tsx  badge.tsx  command.tsx  drawer.tsx  input.tsx
src/components/ui/popover.tsx  progress.tsx  select.tsx  separator.tsx
src/components/ui/sheet.tsx  skeleton.tsx  sonner.tsx  table.tsx
src/components/ui/textarea.tsx  toggle-group.tsx
src/components/figma/ImageWithFallback.tsx
src/components/aurora/base/AuroraButton.tsx
src/components/aurora/index.ts
src/types/index.ts
src/utils/cn.ts  src/utils/performance.ts  src/utils/dial.ts
src/test/mocks/  src/test/dial.test.ts  src/test/overshoot.test.ts
```

- [ ] **Step 2: Prove nothing referenced them**

Run:

```bash
grep -rn "components/shared\|utils/cn\|utils/performance\|test/mocks\|components/figma\|aurora/base/AuroraButton\|utils/dial\|components/ui/\(alert\|badge\|command\|drawer\|input\|popover\|progress\|select\|separator\|sheet\|skeleton\|sonner\|table\|textarea\|toggle-group\)" src || true
```

Expected: no output. `pnpm typecheck` in Step 5 is the authoritative check — a missed import fails it.

- [ ] **Step 3: Remove the dependencies**

From `package.json`: `@emotion/react`, `@emotion/styled`, `tw-animate-css`, `@radix-ui/react-popover`, `@radix-ui/react-progress`, `@radix-ui/react-separator`, `@radix-ui/react-select`, `@radix-ui/react-toggle-group`, `cmdk`, `vaul`. Then run `pnpm install` to rewrite the lockfile.

- [ ] **Step 4: Remove the stale path aliases**

`tsconfig.app.json`: drop `@mocks/*` and `@hass-connect-fake/mocks/*` (they point at the deleted `src/test/mocks`). `vite.config.ts`: drop the `@/components`, `@/hooks`, `@/stores` (directory does not exist), `@/types`, `@/lib` entries; `@` already covers them.

- [ ] **Step 5: Run the gate**

Run: `pnpm typecheck && pnpm check && pnpm test && pnpm build`
Expected: PASS, **50 tests** (57 minus the 7 dial/overshoot tests), 0 lint errors.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: delete unreachable UI kit and 10 unused dependencies"
```

---

### Task 10: Shrink the Docker build context

Finding 7.

**Files:**
- Modify: `.dockerignore`

- [ ] **Step 1: Add the directories the app never imports**

```
ha-component-kit
graphify-out
.vite-inspect
docs
*.md
```

Keep the existing entries.

- [ ] **Step 2: Verify the context size**

Run: `docker build -t aurora-context . 2>&1 | grep -i "transferring context"` (BuildKit) — expected under 30 MB, down from ~300 MB.

- [ ] **Step 3: Commit**

```bash
git add .dockerignore
git commit -m "chore: keep the vendored repo and reports out of the docker context"
```

---

### Task 11: Build the demo from its own entry

Finding 12. Production stops emitting demo chunks and `App.tsx` stops claiming it does.

**Files:**
- Create: `demo.html`, `src/demo/entry.tsx`, `src/components/providers/AuroraToaster.tsx`, `scripts/assert-no-demo-bundle.mjs`
- Modify: `src/App.tsx:8-18`, `:76-90` (remove the demo branch and the lazy imports)
- Modify: `package.json` scripts (`demo`, `postbuild`)
- Modify: `vite.config.ts` (serve `demo.html` in dev; no change needed for the prod build input)

**Interfaces:**
- Produces: `AuroraToaster()` — the `<Toaster>` config from `App.tsx:92-107`, used by both entries.
- Produces: `node scripts/assert-no-demo-bundle.mjs` — exit 1 when `dist/assets` contains `DemoDashboard-` or `HassConnectFake-`.

- [ ] **Step 1: Extract the toaster**

Move the `Toaster` element and its `toastOptions` into `src/components/providers/AuroraToaster.tsx`; `App.tsx` renders `<AuroraToaster />`.

- [ ] **Step 2: Remove the demo branch from `App.tsx`**

Delete the `isDemo` ternary, the two lazy imports, and the `DemoDashboard` import. `App` always renders `<HassConnect …><ConnectionGate><Dashboard /></ConnectionGate></HassConnect>` plus the toaster.

- [ ] **Step 3: Add the demo entry**

`demo.html`: same head as `index.html`, `<script src="/config.js"></script>`, `<script type="module" src="/src/demo/entry.tsx"></script>`, title `Aurora Demo`.

`src/demo/entry.tsx`: `ThemeProvider defaultTheme="dark"` → `HassConnectFake` → `DemoDashboard` → `AuroraToaster`, mounted with `createRoot`, and `initPerformanceProfile()` first (mirror `main.tsx`).

`package.json`:

```json
"demo": "vite --mode demo --open /demo.html",
"postbuild": "node scripts/assert-no-demo-bundle.mjs"
```

- [ ] **Step 4: Add the bundle guard**

`scripts/assert-no-demo-bundle.mjs`: read `dist/assets`, exit 1 with a message if any filename starts with `DemoDashboard-` or `HassConnectFake-`.

- [ ] **Step 5: Verify**

Run: `pnpm build` → postbuild exits 0 and `ls dist/assets | grep -i demo` prints nothing.
Run: `pnpm demo` and open `/demo.html` → the demo dashboard loads and ticks.

- [ ] **Step 6: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add demo.html src/demo/entry.tsx src/components/providers/AuroraToaster.tsx scripts/assert-no-demo-bundle.mjs package.json src/App.tsx
git commit -m "chore: build the demo from its own entry so prod ships no demo code"
```

---

### Task 12: Remember checked waste pickups

Finding 13.

**Files:**
- Create: `src/lib/pickupChecklist.ts`
- Create: `src/test/pickupChecklist.test.ts`
- Modify: `src/components/aurora/AuroraGarbageCollectionCard.tsx:162`, `:287-292`

**Interfaces:**
- Produces: `loadChecklist(storage: Pick<Storage, "getItem">, entityId: string): string[]` and `toggleChecklist(storage: Pick<Storage, "getItem" | "setItem">, entityId: string, pickupId: string): string[]`, keyed under `aurora-garbage-checklist-v1` as `Record<string, string[]>`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { loadChecklist, toggleChecklist } from "@/lib/pickupChecklist";

const fakeStorage = () => {
	const map = new Map<string, string>();
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
	};
};

describe("pickup checklist", () => {
	it("remembers a checked pickup", () => {
		const storage = fakeStorage();
		toggleChecklist(storage, "calendar.home", "p1");
		expect(loadChecklist(storage, "calendar.home")).toEqual(["p1"]);
	});

	it("unchecks, and keeps calendars separate", () => {
		const storage = fakeStorage();
		toggleChecklist(storage, "calendar.home", "p1");
		toggleChecklist(storage, "calendar.home", "p1");
		expect(loadChecklist(storage, "calendar.home")).toEqual([]);
		toggleChecklist(storage, "calendar.work", "p2");
		expect(loadChecklist(storage, "calendar.home")).toEqual([]);
	});

	it("survives corrupt storage", () => {
		const storage = fakeStorage();
		storage.setItem("aurora-garbage-checklist-v1", "{nope");
		expect(loadChecklist(storage, "calendar.home")).toEqual([]);
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/pickupChecklist.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement and wire the card**

Implement the two functions with `try/catch` and a `Record<string, string[]>` payload. In the card, initialize `completedIds` from `loadChecklist(localStorage, targetEntity ?? "")` (effect on `targetEntity`) and set it from `toggleChecklist` in the check handler.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/pickupChecklist.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test
git add src/lib/pickupChecklist.ts src/test/pickupChecklist.test.ts src/components/aurora/AuroraGarbageCollectionCard.tsx
git commit -m "fix: persist checked waste pickups"
```

---

### Task 13: Sample sensor sparklines instead of every value

Finding 14.

**Files:**
- Modify: `src/lib/historyUtils.ts:131-160`
- Modify: `src/components/aurora/AuroraSensorCard.tsx:251` (comment only, if needed)
- Test: `src/test/live-samples.test.ts`

**Interfaces:**
- `useLiveSampleHistory(entityId: string, numericValue: number | null, maxPoints = 20, minIntervalMs = 5000): LiveSamplePoint[]` — new fourth parameter, default 5 s.

- [ ] **Step 1: Write the failing test**

```ts
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveSampleHistory } from "@/lib/historyUtils";

describe("useLiveSampleHistory", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("keeps at most one sample per interval", () => {
		const { result, rerender } = renderHook(
			({ value }) => useLiveSampleHistory("sensor.power", value),
			{ initialProps: { value: 1 } },
		);
		expect(result.current).toHaveLength(1);

		act(() => vi.advanceTimersByTime(1000));
		rerender({ value: 2 });
		expect(result.current).toHaveLength(1);

		act(() => vi.advanceTimersByTime(4000));
		rerender({ value: 3 });
		expect(result.current).toHaveLength(2);
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/live-samples.test.ts`
Expected: FAIL — length 2 after the 1 s value change.

- [ ] **Step 3: Add the interval guard**

Track `lastSampleAtRef` and skip appending when `Date.now() - lastSampleAtRef.current < minIntervalMs`. Reset the ref when `entityId` changes, alongside the existing reset.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/live-samples.test.ts`
Expected: PASS.

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test
git add src/lib/historyUtils.ts src/test/live-samples.test.ts
git commit -m "perf: sample sensor sparklines at most every 5 seconds"
```

---

### Task 14: Clear the demo ticker ref on cleanup

Finding 16.

**Files:**
- Modify: `src/demo/hooks/useDemoEntityTicker.ts:80-83`
- Test: `src/test/demo-ticker.test.ts`

**Interfaces:**
- Consumes: `useHass` store.
- Produces: nothing.

- [ ] **Step 1: Write the failing test**

```ts
import { useHass } from "@hakit/core";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDemoEntityTicker } from "@/demo/hooks/useDemoEntityTicker";

describe("useDemoEntityTicker", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
		useHass.setState({
			entities: {
				"sensor.demo_temperature": {
					entity_id: "sensor.demo_temperature",
					state: "20.00",
					attributes: {},
					last_changed: "",
					last_updated: "",
					context: { id: "", user_id: null, parent_id: null },
				},
			} as never,
		});
	});
	afterEach(() => vi.useRealTimers());

	it("still ticks after a StrictMode remount", () => {
		const first = renderHook(() => useDemoEntityTicker());
		first.unmount();
		renderHook(() => useDemoEntityTicker());

		vi.advanceTimersByTime(2000);
		expect(useHass.getState().entities["sensor.demo_temperature"].state).not.toBe("20.00");
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/demo-ticker.test.ts`
Expected: FAIL — state stays `20.00`.

- [ ] **Step 3: Fix the cleanup**

```ts
return () => {
	if (intervalRef.current) clearInterval(intervalRef.current);
	intervalRef.current = null;
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/demo-ticker.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm typecheck && pnpm check && pnpm test
git add src/demo/hooks/useDemoEntityTicker.ts src/test/demo-ticker.test.ts
git commit -m "fix: let the demo ticker restart after a strict mode remount"
```

---

### Task 15: Set the page title and icon

Finding 15.

**Files:**
- Modify: `index.html:5`, `:10`
- Create: `public/aurora.svg`
- Test: `src/test/meta.test.ts`

**Interfaces:** none.

- [ ] **Step 1: Write the failing test**

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("index.html", () => {
	it("is branded, not the Vite starter", () => {
		const html = readFileSync("index.html", "utf8");
		expect(html).toContain("<title>Aurora Dashboard</title>");
		expect(html).toContain('href="/aurora.svg"');
		expect(html).not.toContain("vite.svg");
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/test/meta.test.ts`
Expected: FAIL — title is `Vite + React + TS`.

- [ ] **Step 3: Fix the head and add the icon**

Set the title, point the icon at `/aurora.svg`, and add a minimal SVG (one glass-coloured rounded square with an "A" or a simple sun) to `public/aurora.svg`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/test/meta.test.ts`
Expected: PASS.

- [ ] **Step 5: Gate and commit**

```bash
pnpm typecheck && pnpm check && pnpm test && pnpm build
git add index.html public/aurora.svg src/test/meta.test.ts
git commit -m "chore: brand the kiosk page title and icon"
```

---

## Final verification

- [ ] `pnpm typecheck` — clean.
- [ ] `pnpm check` — 0 errors.
- [ ] `pnpm test` — 64 tests expected: 50 after Task 9, plus 3 (Task 1), 1 (Task 3), 1 (Task 5), 2 (Task 7), 1 (Task 8), 3 (Task 12), 1 (Task 13), 1 (Task 14), 1 (Task 15) = 64.
- [ ] `pnpm build` — succeeds, `postbuild` guard passes, no demo chunk in `dist/assets`.
- [ ] `docker build -t aurora-audit .` — succeeds; `docker run --rm -e HA_URL=http://ha.local -e HA_TOKEN=x aurora-audit sh -c 'cat /usr/share/nginx/html/config.js'` prints the runtime config.
- [ ] `grep -rn "Math.random" src --include='*.tsx' --include='*.ts'` — only the demo ticker and the out-of-scope energy view match.
- [ ] Demo on the tablet: `pnpm demo`, open every card, check the car view and the family map credit.

## Self-review notes

- Findings 1–16 each map to a task (table above); no finding is left without one.
- Task 9 runs after Task 8 so the light helper stays alive, and it states the expected test count change.
- No task adds a dependency; Task 9 removes ten.
- The one line that cannot be tested automatically is the map credit (MapLibre does not mount in jsdom); it has a manual check.
- The energy view (static `450 W`, random trend) was not an audit finding and stays out of scope; the Task 5 guard deliberately scans only the top-level card files so it does not fail on it.
