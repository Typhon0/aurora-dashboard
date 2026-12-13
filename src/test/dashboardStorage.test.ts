import { describe, expect, it } from "vitest";
import type { CardConfig } from "@/lib/cardRegistry";
import { buildDashboardFromEntities } from "@/lib/dashboardBuilder";
import {
	addCardToDashboard,
	buildResponsiveLayouts,
	CARDS_STORAGE_KEY,
	DASHBOARD_COLS,
	DASHBOARD_GRID_METRICS,
	generateAutoLayout,
	LAYOUT_STORAGE_KEY,
	loadDashboard,
	normalizeCards,
	normalizeLayout,
	RESPONSIVE_LAYOUTS_STORAGE_KEY,
	removeCardFromDashboard,
	resetDashboardLayout,
	saveDashboard,
	updateDashboardLayout,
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

/** The 4×2 kiosk wall, plus a couple of oversized cards to force clamping. */
const responsiveCards = [
	{ id: "clock", size: "feature" },
	{ id: "weather", size: "bigsquare" },
	{ id: "salon", size: "tall" },
	{ id: "cuisine", size: "bigsquare" },
	{ id: "chambre", size: "xtall" },
	{ id: "bureau", size: "bigsquare" },
] as Pick<CardConfig, "id" | "size">[];

function overlaps(
	a: { x: number; y: number; w: number; h: number },
	b: { x: number; y: number; w: number; h: number },
): boolean {
	return (
		a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
	);
}

/** Every item stays inside `cols`, and no two items collide. */
function expectPackableInto(
	layout: readonly { i: string; x: number; y: number; w: number; h: number }[],
	cols: number,
) {
	expect(layout.length).toBeGreaterThan(0);
	for (const item of layout) {
		expect({
			id: item.i,
			insideCols: item.x >= 0 && item.x + item.w <= cols,
		}).toEqual({ id: item.i, insideCols: true });
	}
	for (let i = 0; i < layout.length; i++) {
		for (let j = i + 1; j < layout.length; j++) {
			expect({
				a: layout[i].i,
				b: layout[j].i,
				apart: !overlaps(layout[i], layout[j]),
			}).toEqual({
				a: layout[i].i,
				b: layout[j].i,
				apart: true,
			});
		}
	}
}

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

	it("forces a room section to the tall size and raises its stored height", () => {
		const cards = normalizeCards([
			{
				id: "salon",
				type: "area",
				entityId: "light.salon",
				entityIds: ["light.salon", "sensor.salon_temperature"],
				size: "bigsquare",
			},
			{
				id: "camera-1",
				type: "camera",
				entityId: "camera.front_door",
				size: "bigsquare",
			},
		]);

		expect(cards.map((card) => card.size)).toEqual(["tall", "bigsquare"]);

		const layout = normalizeLayout(
			[
				{ i: "salon", x: 2, y: 4, w: 2, h: 2 },
				{ i: "camera-1", x: 0, y: 0, w: 2, h: 2 },
			],
			cards,
		);

		expect(layout.find((item) => item.i === "salon")).toMatchObject({
			x: 2,
			y: 4,
			w: 2,
			h: 3,
			minW: 2,
			minH: 3,
		});
		// Only room sections move.
		expect(layout.find((item) => item.i === "camera-1")).toMatchObject({
			h: 2,
			minH: 2,
		});
	});

	it("migrates a saved pre-change room section once and idempotently", () => {
		const storage = fakeStorage({
			[CARDS_STORAGE_KEY]: JSON.stringify([
				{
					id: "salon",
					type: "area",
					entityId: "light.salon",
					entityIds: ["light.salon"],
					size: "bigsquare",
				},
			]),
			"aurora-dashboard-layout-v1": JSON.stringify([
				{ i: "salon", x: 0, y: 0, w: 2, h: 2 },
			]),
		});

		const migrated = loadDashboard(storage);
		expect(migrated.cards[0]?.size).toBe("tall");
		expect(migrated.layout[0]).toMatchObject({ h: 3, minH: 3 });

		saveDashboard(storage, migrated);
		expect(loadDashboard(storage)).toEqual(migrated);
	});

	it("pushes down whatever a grown room section now covers", () => {
		const cards = normalizeCards([
			{
				id: "salon",
				type: "area",
				entityId: "light.salon",
				entityIds: ["light.salon"],
				size: "bigsquare",
			},
			{ id: "clock", type: "time", entityId: "sensor.time", size: "feature" },
		]);

		const layout = normalizeLayout(
			[
				{ i: "salon", x: 0, y: 0, w: 2, h: 2 },
				{ i: "clock", x: 0, y: 2, w: 2, h: 1 },
			],
			cards,
		);

		const salon = layout.find((item) => item.i === "salon");
		const clock = layout.find((item) => item.i === "clock");
		expect(salon).toMatchObject({ y: 0, h: 3 });
		// The third row the section now owns is not shared with the clock.
		expect(clock?.y).toBeGreaterThanOrEqual(3);
	});

	it("persists removals", () => {
		const storage = fakeStorage();
		saveDashboard(
			storage,
			addCardToDashboard({ cards: [], layout: [] }, camera),
		);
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

	it("falls back to defaults only when nothing is stored", () => {
		expect(loadDashboard(fakeStorage(), [camera]).cards).toEqual([camera]);
		const cleared = fakeStorage({ "aurora-dashboard-cards-v1": "[]" });
		expect(loadDashboard(cleared, [camera]).cards).toEqual([]);
	});

	it("gives every generated card a position that survives a reload", () => {
		const storage = fakeStorage();
		const seeded = buildDashboardFromEntities({
			"sensor.temperature": {
				entity_id: "sensor.temperature",
				state: "21.5",
				attributes: { friendly_name: "Salon", device_class: "temperature" },
			} as never,
			"weather.home": {
				entity_id: "weather.home",
				state: "sunny",
				attributes: { friendly_name: "Maison" },
			} as never,
		});

		const first = loadDashboard(storage, seeded);
		expect(first.layout).toHaveLength(seeded.length);
		for (const item of first.layout) {
			expect(Number.isFinite(item.x) && Number.isFinite(item.y)).toBe(true);
			expect(item.w).toBeGreaterThan(0);
			expect(item.h).toBeGreaterThan(0);
		}

		saveDashboard(storage, first);
		expect(loadDashboard(storage)).toEqual(first);
	});

	it("never overlaps two generated cards", () => {
		const cards = [
			{ id: "clock", size: "feature" },
			{ id: "weather", size: "bigsquare" },
			{ id: "salon", size: "bigsquare" },
			{ id: "bureau", size: "bigsquare" },
			{ id: "sensor", size: "widget" },
			{ id: "camera", size: "bigsquare" },
			{ id: "car", size: "bigsquare" },
		] as Pick<CardConfig, "id" | "size">[];
		const layout = generateAutoLayout(cards);

		for (const [index, a] of layout.entries()) {
			for (const b of layout.slice(index + 1)) {
				const apart =
					a.x + a.w <= b.x ||
					b.x + b.w <= a.x ||
					a.y + a.h <= b.y ||
					b.y + b.h <= a.y;
				expect({ a: a.i, b: b.i, apart }).toEqual({
					a: a.i,
					b: b.i,
					apart: true,
				});
			}
		}
	});

	it("survives corrupt JSON and unknown sizes/types", () => {
		const storage = fakeStorage({
			"aurora-dashboard-cards-v1": "{not json",
			"aurora-dashboard-layout-v1": "[]",
		});
		expect(() => loadDashboard(storage)).not.toThrow();
		// Corrupt cards must not silently empty the dashboard.
		expect(loadDashboard(storage, [camera]).cards).toEqual([camera]);

		expect(
			normalizeCards([
				{ id: "a", type: "light", entityId: "light.a", size: "2x1" },
				{ id: "b", type: "not_a_card", entityId: "x.y", size: "widget" },
			]),
		).toEqual([
			{ id: "a", type: "light", entityId: "light.a", size: "widget" },
		]);
	});

	it("clamps a generated layout to the column count it is asked for", () => {
		for (const cols of [8, 6, 4, 2] as const) {
			expectPackableInto(generateAutoLayout(responsiveCards, cols), cols);
		}
	});

	it("never lets a card outgrow a column count narrower than itself", () => {
		const [item] = generateAutoLayout([{ id: "camera", size: "bigsquare" }], 1);
		expect(item).toMatchObject({ x: 0, w: 1, minW: 1, h: 2 });
		expect(Number.isFinite(item.y)).toBe(true);
	});

	it("builds one layout per breakpoint, keeping lg as the stored one", () => {
		const stored = generateAutoLayout(responsiveCards);
		const layouts = buildResponsiveLayouts(responsiveCards, stored);

		expect(Object.keys(layouts).sort()).toEqual(["lg", "md", "sm", "xs"]);
		expect(layouts.lg).toBe(stored);

		for (const key of ["lg", "md", "sm", "xs"] as const) {
			expect(layouts[key]).toHaveLength(responsiveCards.length);
			expectPackableInto(layouts[key], DASHBOARD_COLS[key]);
		}
	});

	it("keeps row height and gutter shrinking with the column count", () => {
		const order = ["lg", "md", "sm", "xs"] as const;
		expect(Object.keys(DASHBOARD_GRID_METRICS).sort()).toEqual(
			[...order].sort(),
		);
		expect(DASHBOARD_GRID_METRICS.lg).toEqual({
			rowHeight: 170,
			margin: [20, 20],
		});

		for (let i = 1; i < order.length; i++) {
			const roomier = DASHBOARD_GRID_METRICS[order[i - 1]];
			const tighter = DASHBOARD_GRID_METRICS[order[i]];
			expect(tighter.rowHeight).toBeLessThan(roomier.rowHeight);
			expect(tighter.margin[0]).toBeLessThan(roomier.margin[0]);
		}
	});

	it("orders narrower auto-packed breakpoints by the lg visual reading order", () => {
		const cards = [
			{ id: "first", size: "bigsquare" },
			{ id: "second", size: "bigsquare" },
			{ id: "third", size: "bigsquare" },
		] as Pick<CardConfig, "id" | "size">[];
		// User moved "third" to the top-left and pushed "first" below it on lg.
		const customLg = [
			{ i: "third", x: 0, y: 0, w: 2, h: 2 },
			{ i: "second", x: 2, y: 0, w: 2, h: 2 },
			{ i: "first", x: 0, y: 2, w: 2, h: 2 },
		];

		const layouts = buildResponsiveLayouts(cards, customLg);
		const byY = (layout: readonly { i: string; y: number; x: number }[]) =>
			[...layout].sort((a, b) => a.y - b.y || a.x - b.x).map((l) => l.i);

		expect(byY(layouts.xs)).toEqual(["third", "second", "first"]);
		expect(byY(layouts.sm)).toEqual(["third", "second", "first"]);
		expect(byY(layouts.md)).toEqual(["third", "second", "first"]);
	});

	it("persists per-breakpoint overrides independently of lg and resets cleanly", () => {
		const storage = fakeStorage();
		const second: CardConfig = {
			id: "light-1",
			type: "light",
			entityId: "light.salon",
			size: "widget",
		};
		let state = addCardToDashboard(
			addCardToDashboard({ cards: [], layout: [] }, camera),
			second,
		);

		// Customize xs (2 cols): put light-1 above camera-1.
		state = updateDashboardLayout(state, "xs", [
			{ i: "light-1", x: 0, y: 0, w: 1, h: 1 },
			{ i: "camera-1", x: 0, y: 1, w: 2, h: 2 },
		]);
		expect(saveDashboard(storage, state)).toBe(true);

		const reloaded = loadDashboard(storage);
		expect(reloaded.layouts?.xs).toHaveLength(2);
		expect(reloaded.layouts?.xs?.find((i) => i.i === "light-1")?.y).toBe(0);
		// lg remains untouched.
		expect(reloaded.layout.find((i) => i.i === "camera-1")?.y).toBe(0);

		const layouts = buildResponsiveLayouts(
			reloaded.cards,
			reloaded.layout,
			reloaded.layouts,
		);
		expect(layouts.xs.find((i) => i.i === "light-1")?.y).toBe(0);

		// Adding and removing a card keeps breakpoint overrides in sync.
		const third: CardConfig = {
			id: "switch-1",
			type: "switch",
			entityId: "switch.pump",
			size: "feature",
		};
		const withThird = addCardToDashboard(reloaded, third);
		expect(withThird.layouts?.xs?.some((i) => i.i === "switch-1")).toBe(true);
		expectPackableInto(withThird.layouts?.xs ?? [], DASHBOARD_COLS.xs);

		const withoutThird = removeCardFromDashboard(withThird, "switch-1");
		expect(withoutThird.layouts?.xs?.some((i) => i.i === "switch-1")).toBe(
			false,
		);

		// Resetting clears per-breakpoint overrides across reload.
		const reset = resetDashboardLayout(withoutThird);
		saveDashboard(storage, reset);
		expect(loadDashboard(storage).layouts).toBeUndefined();
	});

	it("survives corrupt responsive overrides JSON", () => {
		const storage = fakeStorage({
			"aurora-dashboard-cards-v1": JSON.stringify([camera]),
			"aurora-dashboard-layout-v1": JSON.stringify([
				{ i: "camera-1", x: 0, y: 0, w: 2, h: 2 },
			]),
			[RESPONSIVE_LAYOUTS_STORAGE_KEY]: "{bad json",
		});

		const loaded = loadDashboard(storage);
		expect(loaded.cards).toEqual([camera]);
		expect(loaded.layouts).toBeUndefined();
	});
});
