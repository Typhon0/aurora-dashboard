import { describe, expect, it } from "vitest";
import type { CardConfig, RoomCellSpec } from "@/lib/cardRegistry";
import { buildDashboardFromEntities } from "@/lib/dashboardBuilder";
import {
	addCardToDashboard,
	applySectionVisibilityToAll,
	buildResponsiveLayouts,
	CARDS_STORAGE_KEY,
	canDropCardIntoSection,
	cellSpecToCardConfig,
	DASHBOARD_COLS,
	DASHBOARD_GRID_METRICS,
	type DashboardState,
	extractCardFromSection,
	generateAutoLayout,
	LAYOUT_STORAGE_KEY,
	loadDashboard,
	moveCardIntoSection,
	moveSectionCellToSection,
	normalizeCards,
	normalizeLayout,
	RESPONSIVE_LAYOUTS_STORAGE_KEY,
	removeCardFromDashboard,
	reorderSectionCells,
	resetDashboardLayout,
	roomKeyForCard,
	saveDashboard,
	updateCardInDashboard,
	updateDashboardLayout,
} from "@/lib/dashboardStorage";
import { resolveRoomCells } from "@/lib/roomCellSpecs";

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

	it("never grows the gutter as columns narrow, and keeps the kiosk row dense", () => {
		const order = ["lg", "md", "sm", "xs"] as const;
		expect(Object.keys(DASHBOARD_GRID_METRICS).sort()).toEqual(
			[...order].sort(),
		);
		expect(DASHBOARD_GRID_METRICS.lg).toEqual({
			rowHeight: 142,
			margin: [16, 16],
		});

		for (let i = 1; i < order.length; i++) {
			const roomier = DASHBOARD_GRID_METRICS[order[i - 1]];
			const tighter = DASHBOARD_GRID_METRICS[order[i]];
			expect(tighter.margin[0]).toBeLessThanOrEqual(roomier.margin[0]);
		}

		// lg is the exception on purpose: it is the kiosk preset, denser than md
		// so the eight tall sections fit one 1080p screen without scrolling.
		expect(DASHBOARD_GRID_METRICS.lg.rowHeight).toBeLessThan(
			DASHBOARD_GRID_METRICS.md.rowHeight,
		);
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

describe("saved room cells", () => {
	it("keeps the room key and the resolved cells across a reload", () => {
		const [card] = normalizeCards([
			{
				id: "area-buanderie",
				type: "area",
				entityId: "water_heater.ballon",
				entityIds: ["water_heater.ballon", "sensor.ballon_probe"],
				roomKey: "buanderie",
				cellSpecs: {
					"water_heater.ballon": {
						kind: "water_heater",
						entityId: "water_heater.ballon",
						temperatureSensorId: "sensor.ballon_probe",
					},
				},
				size: "tall",
			},
		]);

		expect(card.roomKey).toBe("buanderie");
		expect(card.cellSpecs?.["water_heater.ballon"]).toMatchObject({
			kind: "water_heater",
			temperatureSensorId: "sensor.ballon_probe",
		});
	});

	it("drops a malformed cell instead of failing the dashboard", () => {
		const [card] = normalizeCards([
			{
				id: "area-salon",
				type: "area",
				entityId: "light.salon",
				cellSpecs: {
					broken: "not a cell",
					unknown: { kind: "spaceship", entityId: "light.salon" },
					empty: { kind: "fridge" },
				},
				size: "tall",
			},
		]);

		expect(card.cellSpecs).toBeUndefined();
	});

	it("sanitises a saved spec whose list fields are not lists", () => {
		const [card] = normalizeCards([
			{
				id: "area-salon",
				type: "area",
				entityId: "light.salon",
				cellSpecs: {
					"light.salon": {
						kind: "group_light",
						entityId: "light.salon",
						// A string here would make the card iterate characters.
						entityIds: "light.salon",
						secondaryEntityIds: 42,
						lockedHours: "night",
						gender: "x",
					},
				},
				size: "tall",
			},
		]);

		const spec = card.cellSpecs?.["light.salon"];
		expect(spec?.kind).toBe("group_light");
		expect(spec?.entityIds).toBeUndefined();
		expect(spec?.secondaryEntityIds).toBeUndefined();
		expect(spec?.lockedHours).toBeUndefined();
		expect(spec?.gender).toBeUndefined();
	});

	it("keeps the list fields of a well-formed spec", () => {
		const [card] = normalizeCards([
			{
				id: "area-salon",
				type: "area",
				entityId: "light.salon",
				cellSpecs: {
					"light.salon": {
						kind: "group_light",
						entityId: "light.salon",
						entityIds: ["light.salon", "light.salon_spots"],
						secondaryEntityIds: ["sensor.salon_lux"],
						lockedHours: [22, 6],
					},
				},
				size: "tall",
			},
		]);

		expect(card.cellSpecs?.["light.salon"]).toMatchObject({
			entityIds: ["light.salon", "light.salon_spots"],
			secondaryEntityIds: ["sensor.salon_lux"],
			lockedHours: [22, 6],
		});
	});

	it("keeps the partner entities of a saved smart display", () => {
		const [card] = normalizeCards([
			{
				id: "area-cuisine",
				type: "area",
				entityId: "sensor.cuisine_timers",
				cellSpecs: {
					"sensor.cuisine_timers": {
						kind: "nest_hub",
						entityId: "sensor.cuisine_timers",
						mediaPlayerEntityId: "media_player.cuisine",
						timersEntityId: "sensor.cuisine_timers",
						alarmsEntityId: "sensor.cuisine_alarms",
						alarmVolumeEntityId: "number.cuisine_alarm_volume",
						dndSwitchEntityId: "switch.cuisine_do_not_disturb",
						rebootButtonEntityId: "button.cuisine_reboot",
					},
				},
				size: "tall",
			},
		]);

		expect(card.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			mediaPlayerEntityId: "media_player.cuisine",
			timersEntityId: "sensor.cuisine_timers",
			alarmsEntityId: "sensor.cuisine_alarms",
			alarmVolumeEntityId: "number.cuisine_alarm_volume",
			dndSwitchEntityId: "switch.cuisine_do_not_disturb",
			rebootButtonEntityId: "button.cuisine_reboot",
		});
	});

	it("drops a partner entity that is not an entity id", () => {
		const [card] = normalizeCards([
			{
				id: "area-cuisine",
				type: "area",
				entityId: "sensor.cuisine_timers",
				cellSpecs: {
					"sensor.cuisine_timers": {
						kind: "nest_hub",
						entityId: "sensor.cuisine_timers",
						mediaPlayerEntityId: 42,
						alarmsEntityId: "",
					},
				},
				size: "tall",
			},
		]);

		const spec = card.cellSpecs?.["sensor.cuisine_timers"];
		expect(spec?.kind).toBe("nest_hub");
		expect(spec?.mediaPlayerEntityId).toBeUndefined();
		expect(spec?.alarmsEntityId).toBeUndefined();
	});

	it("derives the room key of a saved section from its id", () => {
		expect(roomKeyForCard({ id: "area-cuisine" })).toBe("cuisine");
		expect(roomKeyForCard({ id: "fixture-area" })).toBeUndefined();
		expect(roomKeyForCard({ id: "area-salon", roomKey: "salon" })).toBe(
			"salon",
		);
	});
});

describe("section header visibility", () => {
	const section: CardConfig = {
		id: "area-salon",
		type: "area",
		entityId: "light.salon",
		entityIds: ["light.salon"],
		title: "Salon",
		subtitle: "Ambiance",
		statusEntityId: "schedule.salon",
		targetEntityId: "sensor.consigne_salon",
		size: "tall",
	};

	const stateWith = (): DashboardState => ({
		cards: [section, camera],
		layout: [
			{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 },
			{ i: "camera-1", x: 2, y: 0, w: 2, h: 2 },
		],
		layouts: { xs: [{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 }] },
	});

	it("keeps each flag, including false, across a save and reload", () => {
		const storage = fakeStorage();
		const cards = normalizeCards([
			{
				id: "area-salon",
				type: "area",
				entityId: "light.salon",
				showTitle: false,
				showSubtitle: true,
			},
			{
				id: "area-cuisine",
				type: "area",
				entityId: "light.cuisine",
			},
		]);

		expect(cards[0]).toMatchObject({ showTitle: false, showSubtitle: true });
		// An omitted flag stays omitted, so it keeps reading as "shown".
		expect(cards[1]).not.toHaveProperty("showTitle");
		expect(cards[1]).not.toHaveProperty("showSubtitle");
		expect(cards[1]).not.toHaveProperty("showStatus");

		saveDashboard(storage, { cards, layout: normalizeLayout([], cards) });
		const reloaded = loadDashboard(storage);
		expect(reloaded.cards[0]).toMatchObject({
			showTitle: false,
			showSubtitle: true,
		});
		expect(reloaded.cards[1]).not.toHaveProperty("showTitle");
	});

	it("drops a flag that is not a boolean instead of coercing it", () => {
		const [card] = normalizeCards([
			{
				id: "area-salon",
				type: "area",
				entityId: "light.salon",
				showTitle: "false",
				showSubtitle: 0,
				showStatus: null,
			},
		]);

		expect(card).not.toHaveProperty("showTitle");
		expect(card).not.toHaveProperty("showSubtitle");
		expect(card).not.toHaveProperty("showStatus");
	});

	it("rewrites one section header and leaves its geometry alone", () => {
		const state = stateWith();
		const next = updateCardInDashboard(state, "area-salon", {
			title: "Séjour",
			subtitle: "",
			showTitle: false,
			showSubtitle: false,
			showStatus: false,
			statusEntityId: "",
			targetEntityId: undefined,
		});

		expect(next.cards[0]).toMatchObject({
			id: "area-salon",
			title: "Séjour",
			showTitle: false,
			showSubtitle: false,
			showStatus: false,
		});
		// A cleared field is dropped, never stored as an empty string.
		expect(next.cards[0]).not.toHaveProperty("subtitle");
		expect(next.cards[0]).not.toHaveProperty("statusEntityId");
		expect(next.cards[0]).not.toHaveProperty("targetEntityId");

		// The other card and both layout stores are carried over untouched.
		expect(next.cards[1]).toBe(state.cards[1]);
		expect(next.layout).toBe(state.layout);
		expect(next.layouts).toBe(state.layouts);
		// The original state is not mutated.
		expect(state.cards[0]).toBe(section);
	});

	it("keeps a link the patch does not mention", () => {
		const next = updateCardInDashboard(stateWith(), "area-salon", {
			showStatus: false,
		});

		expect(next.cards[0]).toMatchObject({
			statusEntityId: "schedule.salon",
			targetEntityId: "sensor.consigne_salon",
			showStatus: false,
		});
	});

	it("returns the same state for an unknown card", () => {
		const state = stateWith();
		expect(updateCardInDashboard(state, "missing", { title: "Nope" })).toBe(
			state,
		);
	});

	it("applies one visibility to every section and nothing else", () => {
		const state = stateWith();
		const next = applySectionVisibilityToAll(state, {
			showTitle: true,
			showSubtitle: false,
			showStatus: false,
		});

		expect(next.cards[0]).toMatchObject({
			showTitle: true,
			showSubtitle: false,
			showStatus: false,
			// Titles, subtitles and links are not part of the bulk change.
			title: "Salon",
			subtitle: "Ambiance",
			statusEntityId: "schedule.salon",
			targetEntityId: "sensor.consigne_salon",
		});
		// A non-section card keeps its identity and gains no flags.
		expect(next.cards[1]).toBe(state.cards[1]);
		expect(next.cards[1]).not.toHaveProperty("showTitle");
		expect(next.layout).toBe(state.layout);
		expect(next.layouts).toBe(state.layouts);
	});
});

describe("dropping a standalone card into a section", () => {
	const lightCard: CardConfig = {
		id: "light-salon",
		type: "light",
		entityId: "light.lampe_salon",
		title: "Lampe salon",
		size: "control",
	};

	const salonSection: CardConfig = {
		id: "area-salon",
		type: "area",
		entityId: "light.table_salon",
		entityIds: ["light.table_salon", "sensor.salon_temperature"],
		title: "Salon",
		roomKey: "salon",
		size: "tall",
	};

	/** The section plus the standalone cards, wired into both layout stores. */
	function sectionState(
		section: CardConfig,
		cards: readonly CardConfig[],
	): DashboardState {
		return {
			cards: [section, ...cards],
			layout: [
				{ i: section.id, x: 0, y: 0, w: 2, h: 3 },
				...cards.map((card, index) => ({
					i: card.id,
					x: 2 + index,
					y: 0,
					w: 1,
					h: 1,
				})),
			],
			layouts: {
				xs: [
					{ i: section.id, x: 0, y: 0, w: 2, h: 3 },
					...cards.map((card, index) => ({
						i: card.id,
						x: 0,
						y: 3 + index,
						w: 1,
						h: 1,
					})),
				],
			},
		};
	}

	const sectionOf = (state: DashboardState, id: string) =>
		state.cards.find((card) => card.id === id);

	it("refuses composite cards and widgets without a real entity", () => {
		for (const type of [
			"area",
			"entities",
			"actions",
			"status_list",
			"family",
		]) {
			expect(
				canDropCardIntoSection({ type, entityId: "light.salon" } as Pick<
					CardConfig,
					"type" | "entityId"
				>),
			).toBe(false);
		}

		// An entityless clock or calendar is not something a section can draw.
		expect(canDropCardIntoSection({ type: "time", entityId: "time" })).toBe(
			false,
		);
		expect(canDropCardIntoSection({ type: "calendar", entityId: "" })).toBe(
			false,
		);
		expect(
			canDropCardIntoSection({ type: "light", entityId: "light.salon" }),
		).toBe(true);
		expect(
			canDropCardIntoSection({ type: "car", entityId: "sensor.audi" }),
		).toBe(true);
	});

	it("moves a light and seeds the cells the section already drew", () => {
		const state = sectionState(salonSection, [lightCard]);
		const next = moveCardIntoSection(state, "light-salon", "area-salon");
		const section = sectionOf(next, "area-salon");

		expect(section?.entityIds).toEqual([
			"light.table_salon",
			"sensor.salon_temperature",
			"light.lampe_salon",
		]);
		expect(section?.entityId).toBe("light.table_salon");
		// Every pre-existing cell is seeded, so no tile disappears on drop.
		expect(section?.cellSpecs?.["light.table_salon"]).toMatchObject({
			kind: "domain",
			entityId: "light.table_salon",
		});
		expect(section?.cellSpecs?.["sensor.salon_temperature"]).toMatchObject({
			kind: "domain",
			entityId: "sensor.salon_temperature",
		});
		expect(section?.cellSpecs?.["light.lampe_salon"]).toMatchObject({
			kind: "domain",
			entityId: "light.lampe_salon",
			labelOverride: "Lampe salon",
		});

		// The standalone card and its coordinates are gone from every store.
		expect(next.cards.some((card) => card.id === "light-salon")).toBe(false);
		expect(next.layout.some((item) => item.i === "light-salon")).toBe(false);
		expect(next.layouts?.xs?.some((item) => item.i === "light-salon")).toBe(
			false,
		);
		// The section itself never moves.
		expect(next.layout.find((item) => item.i === "area-salon")).toEqual({
			i: "area-salon",
			x: 0,
			y: 0,
			w: 2,
			h: 3,
		});
	});

	it("inserts before the trailing shortcut cells of a section", () => {
		const cuisineSection: CardConfig = {
			id: "area-cuisine",
			type: "area",
			entityId: "light.cuisine",
			// The climate is only drawn by a shortcut, never by its own cell.
			entityIds: [
				"light.cuisine",
				"sensor.cuisine_temperature",
				"climate.cuisine",
			],
			roomKey: "cuisine",
			cellSpecs: {
				"light.cuisine": { kind: "domain", entityId: "light.cuisine" },
				"sensor.cuisine_temperature": {
					kind: "domain",
					entityId: "sensor.cuisine_temperature",
				},
				"cuisine-shortcut-eclairage": {
					kind: "shortcut",
					cellId: "cuisine-shortcut-eclairage",
					entityId: "light.cuisine",
					labelOverride: "Éclairage",
				},
				"cuisine-shortcut-chauffage": {
					kind: "shortcut",
					cellId: "cuisine-shortcut-chauffage",
					entityId: "climate.cuisine",
					labelOverride: "Chauffage",
				},
			},
			size: "tall",
		};
		const planCard: CardConfig = {
			id: "light-plan",
			type: "light",
			entityId: "light.cuisine_plan",
			size: "control",
		};

		const next = moveCardIntoSection(
			sectionState(cuisineSection, [planCard]),
			"light-plan",
			"area-cuisine",
		);
		const section = sectionOf(next, "area-cuisine");

		expect(section?.entityIds).toEqual([
			"light.cuisine",
			"sensor.cuisine_temperature",
			"light.cuisine_plan",
			"climate.cuisine",
		]);
		// The shortcuts keep their place after the real cells.
		expect(section?.cellSpecs?.["cuisine-shortcut-eclairage"]).toMatchObject({
			kind: "shortcut",
		});
		expect(section?.cellSpecs?.["climate.cuisine"]).toBeUndefined();
	});

	it("keeps a smart display's player and countdowns", () => {
		const hubSection: CardConfig = {
			...salonSection,
			id: "area-cuisine",
			entityId: "light.cuisine",
			entityIds: ["light.cuisine"],
			roomKey: "cuisine",
			cellSpecs: {
				"light.cuisine": { kind: "domain", entityId: "light.cuisine" },
			},
		};
		const hubCard: CardConfig = {
			id: "hub-cuisine",
			type: "nest_hub",
			entityId: "sensor.cuisine_timers",
			relatedEntityIds: [
				"media_player.cuisine",
				"sensor.cuisine_alarms",
				"number.cuisine_alarm_volume",
			],
			title: "Écran cuisine",
			size: "control",
		};

		const next = moveCardIntoSection(
			sectionState(hubSection, [hubCard]),
			"hub-cuisine",
			"area-cuisine",
		);
		const spec = sectionOf(next, "area-cuisine")?.cellSpecs?.[
			"sensor.cuisine_timers"
		];

		expect(spec).toMatchObject({
			kind: "nest_hub",
			entityId: "sensor.cuisine_timers",
			timersEntityId: "sensor.cuisine_timers",
			alarmsEntityId: "sensor.cuisine_alarms",
			mediaPlayerEntityId: "media_player.cuisine",
			alarmVolumeEntityId: "number.cuisine_alarm_volume",
			labelOverride: "Écran cuisine",
		});
	});

	it("keeps a vehicle, its sensors and its custom title", () => {
		const carCard: CardConfig = {
			id: "car-audi",
			type: "car",
			entityId: "sensor.audi_location",
			relatedEntityIds: ["lock.audi", "sensor.audi_battery"],
			title: "Audi",
			size: "bigsquare",
		};

		const next = moveCardIntoSection(
			sectionState(salonSection, [carCard]),
			"car-audi",
			"area-salon",
		);
		const spec = sectionOf(next, "area-salon")?.cellSpecs?.[
			"sensor.audi_location"
		];

		expect(spec).toMatchObject({
			kind: "vehicle_cell",
			entityId: "sensor.audi_location",
			secondaryEntityIds: ["lock.audi", "sensor.audi_battery"],
			labelOverride: "Audi",
		});
	});

	it("keeps a fridge's door and eco switch", () => {
		const fridgeCard: CardConfig = {
			id: "fridge-1",
			type: "fridge",
			entityId: "sensor.frigo_temperature",
			relatedEntityIds: ["binary_sensor.frigo_porte", "switch.frigo_eco"],
			title: "Frigo",
			size: "control",
		};

		const next = moveCardIntoSection(
			sectionState(salonSection, [fridgeCard]),
			"fridge-1",
			"area-salon",
		);
		const spec = sectionOf(next, "area-salon")?.cellSpecs?.[
			"sensor.frigo_temperature"
		];

		expect(spec).toMatchObject({
			kind: "fridge",
			entityId: "sensor.frigo_temperature",
			doorEntityId: "binary_sensor.frigo_porte",
			ecoSwitchEntityId: "switch.frigo_eco",
			labelOverride: "Frigo",
		});
	});

	it("integrates a duplicate without doubling the cell", () => {
		const section: CardConfig = {
			...salonSection,
			entityIds: ["light.lampe_salon"],
			cellSpecs: {
				"light.lampe_salon": {
					kind: "group_light",
					entityId: "light.lampe_salon",
					entityIds: ["light.lampe_salon", "light.lampe_salon_spots"],
				},
			},
		};

		const next = moveCardIntoSection(
			sectionState(section, [lightCard]),
			"light-salon",
			"area-salon",
		);
		const updated = sectionOf(next, "area-salon");

		expect(updated?.entityIds).toEqual(["light.lampe_salon"]);
		// The richer saved cell is never replaced by a plain domain cell.
		expect(updated?.cellSpecs?.["light.lampe_salon"]).toEqual(
			section.cellSpecs?.["light.lampe_salon"],
		);
		expect(next.cards.some((card) => card.id === "light-salon")).toBe(false);
	});

	it("finds the entity a composite cell already owns", () => {
		const hubSection: CardConfig = {
			...salonSection,
			id: "area-cuisine",
			entityIds: ["sensor.cuisine_timers"],
			roomKey: "cuisine",
			cellSpecs: {
				"sensor.cuisine_timers": {
					kind: "nest_hub",
					entityId: "sensor.cuisine_timers",
					timersEntityId: "sensor.cuisine_timers",
					mediaPlayerEntityId: "media_player.cuisine",
				},
			},
		};
		const playerCard: CardConfig = {
			id: "player-cuisine",
			type: "media_player",
			entityId: "media_player.cuisine",
			size: "feature",
		};

		const next = moveCardIntoSection(
			sectionState(hubSection, [playerCard]),
			"player-cuisine",
			"area-cuisine",
		);

		expect(next.cards.some((card) => card.id === "player-cuisine")).toBe(false);
		expect(
			sectionOf(next, "area-cuisine")?.cellSpecs?.["media_player.cuisine"],
		).toBeUndefined();
		expect(
			sectionOf(next, "area-cuisine")?.cellSpecs?.["sensor.cuisine_timers"],
		).toMatchObject({ kind: "nest_hub" });
	});

	it("wires a smart display's player into the media room", () => {
		const mediaSection: CardConfig = {
			...salonSection,
			id: "area-media",
			entityId: "media_player.salon_tv",
			entityIds: ["media_player.salon_tv"],
			roomKey: "media",
		};
		const hubCard: CardConfig = {
			id: "hub-media",
			type: "nest_hub",
			entityId: "sensor.cuisine_timers",
			relatedEntityIds: ["media_player.cuisine"],
			size: "control",
		};

		const next = moveCardIntoSection(
			sectionState(mediaSection, [hubCard]),
			"hub-media",
			"area-media",
		);
		const section = sectionOf(next, "area-media");

		// The media section reads its players from the section's own ids.
		expect(section?.entityIds).toContain("media_player.cuisine");
		expect(section?.relatedEntityIds).toContain("media_player.cuisine");
		expect(section?.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			mediaPlayerEntityId: "media_player.cuisine",
		});
	});

	it("drops the moved card from every responsive override", () => {
		const state = sectionState(salonSection, [lightCard]);
		const next = moveCardIntoSection(state, "light-salon", "area-salon");

		expect(next.layouts?.xs).toHaveLength(1);
		expect(next.layouts?.xs?.[0]?.i).toBe("area-salon");
	});

	it("leaves the state alone when the drop is impossible", () => {
		const state = sectionState(salonSection, [lightCard]);

		expect(moveCardIntoSection(state, "missing", "area-salon")).toBe(state);
		expect(moveCardIntoSection(state, "light-salon", "missing")).toBe(state);
		expect(moveCardIntoSection(state, "area-salon", "area-salon")).toBe(state);
		// The camera is not a section.
		expect(moveCardIntoSection(state, "light-salon", "camera-1")).toBe(state);
		// A clock has no entity a section could draw.
		const clock: CardConfig = {
			id: "clock",
			type: "time",
			entityId: "time",
			size: "feature",
		};
		const withClock = sectionState(salonSection, [clock]);
		expect(moveCardIntoSection(withClock, "clock", "area-salon")).toBe(
			withClock,
		);
	});
});

describe("a section cell as a standalone card", () => {
	it("rebuilds a smart display with every partner it draws", () => {
		expect(
			cellSpecToCardConfig(
				"sensor.cuisine_timers",
				{
					kind: "nest_hub",
					entityId: "sensor.cuisine_timers",
					timersEntityId: "sensor.cuisine_timers",
					alarmsEntityId: "sensor.cuisine_alarms",
					mediaPlayerEntityId: "media_player.cuisine",
					alarmVolumeEntityId: "number.cuisine_alarm_volume",
					dndSwitchEntityId: "switch.cuisine_dnd",
					rebootButtonEntityId: "button.cuisine_reboot",
					labelOverride: "  Écran cuisine  ",
					scheduleEntityId: "schedule.cuisine",
					tapTargetEntityId: "media_player.cuisine",
				},
				"hub-cuisine",
			),
		).toEqual({
			id: "hub-cuisine",
			type: "nest_hub",
			entityId: "sensor.cuisine_timers",
			relatedEntityIds: [
				"media_player.cuisine",
				"sensor.cuisine_alarms",
				"number.cuisine_alarm_volume",
				"switch.cuisine_dnd",
				"button.cuisine_reboot",
			],
			size: "button",
			title: "Écran cuisine",
			statusEntityId: "schedule.cuisine",
			targetEntityId: "media_player.cuisine",
		});
	});

	it("draws a display from its player when it has no countdown", () => {
		const hub = cellSpecToCardConfig("media_player.cuisine", {
			kind: "nest_hub",
			entityId: "media_player.cuisine",
			mediaPlayerEntityId: "media_player.cuisine",
		});
		expect(hub?.entityId).toBe("media_player.cuisine");
		// The face of the cell is its own entity: nothing is repeated as related.
		expect(hub?.relatedEntityIds).toBeUndefined();
	});

	it("keeps a fridge's door and eco switch", () => {
		expect(
			cellSpecToCardConfig("sensor.frigo_temp", {
				kind: "fridge",
				entityId: "sensor.frigo_temp",
				doorEntityId: "binary_sensor.frigo_door",
				ecoSwitchEntityId: "switch.frigo_eco",
				secondaryEntityIds: ["sensor.frigo_humidite", "sensor.frigo_temp"],
			}),
		).toMatchObject({
			type: "fridge",
			entityId: "sensor.frigo_temp",
			relatedEntityIds: [
				"binary_sensor.frigo_door",
				"switch.frigo_eco",
				"sensor.frigo_humidite",
			],
			size: "button",
		});
	});

	it("keeps a boiler's probe, contact and setpoint", () => {
		expect(
			cellSpecToCardConfig("water_heater.ballon", {
				kind: "water_heater",
				entityId: "water_heater.ballon",
				temperatureSensorId: "sensor.ballon_temperature",
				chargingBinaryId: "binary_sensor.ballon_charging",
				targetNumberId: "number.ballon_target",
			}),
		).toMatchObject({
			type: "water_heater",
			entityId: "water_heater.ballon",
			relatedEntityIds: [
				"sensor.ballon_temperature",
				"binary_sensor.ballon_charging",
				"number.ballon_target",
			],
		});
	});

	it("keeps a charging station's readings and controls", () => {
		expect(
			cellSpecToCardConfig("sensor.wallbox_status", {
				kind: "ev_charger",
				entityId: "sensor.wallbox_status",
				powerEntityId: "sensor.wallbox_power",
				statusEntityId: "sensor.wallbox_status",
				toggleEntityId: "switch.wallbox",
				currentLimitEntityId: "number.wallbox_limit",
			}),
		).toMatchObject({
			type: "ev_charger",
			entityId: "sensor.wallbox_status",
			relatedEntityIds: [
				"sensor.wallbox_power",
				"switch.wallbox",
				"number.wallbox_limit",
			],
		});
	});

	it("keeps a vehicle's sensors and its lock", () => {
		expect(
			cellSpecToCardConfig("lock.audi", {
				kind: "vehicle_cell",
				entityId: "lock.audi",
				secondaryEntityIds: ["sensor.audi_battery", "binary_sensor.audi_door"],
			}),
		).toMatchObject({
			type: "car",
			entityId: "lock.audi",
			relatedEntityIds: ["sensor.audi_battery", "binary_sensor.audi_door"],
			size: "bigsquare",
		});
	});

	it("keeps a person's tracker and last change", () => {
		expect(
			cellSpecToCardConfig("person.camille", {
				kind: "person",
				entityId: "person.camille",
				lastChangedEntityId: "sensor.camille_last_changed",
				trackerEntityId: "device_tracker.camille_phone",
			}),
		).toMatchObject({
			type: "person",
			entityId: "person.camille",
			relatedEntityIds: [
				"sensor.camille_last_changed",
				"device_tracker.camille_phone",
			],
		});
	});

	it("keeps the lights of a grouped fixture", () => {
		expect(
			cellSpecToCardConfig("light.plafond", {
				kind: "group_light",
				entityId: "light.plafond",
				entityIds: ["light.plafond", "light.plafond_spots"],
			}),
		).toMatchObject({
			type: "light",
			entityId: "light.plafond",
			relatedEntityIds: ["light.plafond_spots"],
			size: "control",
		});
	});

	it("infers the card of a plain domain cell from its entity", () => {
		const cases: [string, CardConfig["type"]][] = [
			["light.salon", "light"],
			["switch.prise", "switch"],
			["input_boolean.presence", "switch"],
			["button.reboot", "button"],
			["input_button.start", "button"],
			["script.leave", "trigger"],
			["automation.night", "trigger"],
			["scene.diner", "scene"],
			["climate.salon", "climate"],
			["fan.plafond", "fan"],
			["cover.volet", "cover"],
			["sensor.temperature", "sensor"],
			["binary_sensor.door", "binary_sensor"],
			["number.target", "number"],
			["input_number.limit", "number"],
			["select.source", "select"],
			["input_select.mode", "select"],
			["lock.door", "lock"],
			["media_player.tv", "media_player"],
			["timer.four", "timer"],
			["vacuum.robot", "vacuum"],
			["camera.door", "camera"],
			["alarm_control_panel.home", "alarm"],
			["weather.home", "weather"],
			["calendar.family", "calendar"],
			["person.alex", "person"],
			["water_heater.ballon", "water_heater"],
			// A domain the wall has no card for still yields a readable tile.
			["input_text.note", "sensor"],
		];
		for (const [entityId, type] of cases) {
			expect({
				entityId,
				type: cellSpecToCardConfig(entityId)?.type,
			}).toEqual({ entityId, type });
		}
	});

	it("refuses to turn a shortcut into a card", () => {
		expect(
			cellSpecToCardConfig("light.cuisine", {
				kind: "shortcut",
				cellId: "cuisine-shortcut-eclairage",
				entityId: "light.cuisine",
				labelOverride: "Éclairage",
			}),
		).toBeNull();
	});

	it("derives a unique id from the entity when none is given", () => {
		expect(cellSpecToCardConfig("light.lampe_salon")).toMatchObject({
			id: "light-lampe_salon",
			type: "light",
			entityId: "light.lampe_salon",
			size: "control",
		});
	});
});

describe("extracting a tile out of a section", () => {
	const salonSection: CardConfig = {
		id: "area-salon",
		type: "area",
		entityId: "light.table_salon",
		entityIds: ["light.table_salon"],
		title: "Salon",
		roomKey: "salon",
		size: "tall",
	};
	const lightCard: CardConfig = {
		id: "light-salon",
		type: "light",
		entityId: "light.lampe_salon",
		title: "Lampe salon",
		size: "control",
	};

	/** The section plus the standalone card, wired into both layout stores. */
	function wall(cards: readonly CardConfig[]): DashboardState {
		return {
			cards: [...cards],
			layout: cards.map((card, index) => ({
				i: card.id,
				x: index === 0 ? 0 : 2,
				y: 0,
				w: card.type === "area" ? 2 : 1,
				h: card.type === "area" ? 3 : 1,
			})),
		};
	}

	it("sends a dropped card back to the wall with its label and size", () => {
		const inside = moveCardIntoSection(
			wall([salonSection, lightCard]),
			"light-salon",
			"area-salon",
		);
		const cellKey = "light.lampe_salon";
		expect(
			inside.cards.find((card) => card.id === "area-salon")?.cellSpecs?.[
				cellKey
			],
		).toMatchObject({ kind: "domain", entityId: cellKey });

		const back = extractCardFromSection(inside, "area-salon", cellKey);
		const extracted = back.cards.find(
			(card) => card.entityId === "light.lampe_salon",
		);
		expect(extracted).toMatchObject({
			type: "light",
			entityId: "light.lampe_salon",
			size: "control",
			title: "Lampe salon",
		});
		expect(back.cards.find((card) => card.id === extracted?.id)).toBe(
			extracted,
		);

		// The section keeps its geometry and only loses the tile.
		const section = back.cards.find((card) => card.id === "area-salon");
		expect(section?.entityIds).toEqual(["light.table_salon"]);
		expect(section?.entityId).toBe("light.table_salon");
		expect(section?.cellSpecs?.[cellKey]).toBeUndefined();
		expect(back.layout.find((item) => item.i === "area-salon")).toMatchObject({
			x: 0,
			y: 0,
			w: 2,
			h: 3,
		});
		expect(back.layout.some((item) => item.i === extracted?.id)).toBe(true);
	});

	it("keeps an emptied section on the wall instead of deleting it", () => {
		const single: CardConfig = {
			id: "area-cuisine",
			type: "area",
			entityId: "sensor.cuisine_temperature",
			entityIds: ["sensor.cuisine_temperature"],
			title: "Cuisine",
			cellSpecs: {
				"sensor.cuisine_temperature": {
					kind: "domain",
					entityId: "sensor.cuisine_temperature",
				},
			},
			size: "tall",
		};
		const state = wall([single]);

		const next = extractCardFromSection(
			state,
			"area-cuisine",
			"sensor.cuisine_temperature",
		);
		const section = next.cards.find((card) => card.id === "area-cuisine");

		// An empty section is a place to drop a card back into, not a deletion.
		expect(section).toBeDefined();
		expect(section?.entityIds).toEqual([]);
		expect(section?.entityId).toBe("");
		expect(section?.cellSpecs).toEqual({});
		expect(next.layout.some((item) => item.i === "area-cuisine")).toBe(true);
		// The tile itself is back on the wall.
		expect(
			next.cards.some((card) => card.entityId === "sensor.cuisine_temperature"),
		).toBe(true);
	});

	it("keeps an empty section across a save and a reload", () => {
		const storage = fakeStorage();
		const emptied = extractCardFromSection(
			wall([
				{
					id: "area-cuisine",
					type: "area",
					entityId: "sensor.cuisine_temperature",
					entityIds: ["sensor.cuisine_temperature"],
					title: "Cuisine",
					cellSpecs: {
						"sensor.cuisine_temperature": {
							kind: "domain",
							entityId: "sensor.cuisine_temperature",
						},
					},
					size: "tall",
				},
			]),
			"area-cuisine",
			"sensor.cuisine_temperature",
		);
		expect(saveDashboard(storage, emptied)).toBe(true);

		const reloaded = loadDashboard(storage);
		const section = reloaded.cards.find((card) => card.id === "area-cuisine");
		// A reload must not silently delete the section the user emptied.
		expect(section).toMatchObject({ type: "area", entityId: "" });
		expect(reloaded.layout.some((item) => item.i === "area-cuisine")).toBe(
			true,
		);
	});

	it("takes a composite's unshared partners and keeps the shared ones", () => {
		const section: CardConfig = {
			id: "area-cuisine",
			type: "area",
			entityId: "sensor.frigo_temp",
			entityIds: ["sensor.frigo_temp", "sensor.four_temperature"],
			relatedEntityIds: [
				"binary_sensor.frigo_door",
				"switch.frigo_eco",
				"schedule.cuisine",
			],
			cellSpecs: {
				"sensor.frigo_temp": {
					kind: "fridge",
					entityId: "sensor.frigo_temp",
					doorEntityId: "binary_sensor.frigo_door",
					ecoSwitchEntityId: "switch.frigo_eco",
				},
				"sensor.four_temperature": {
					kind: "domain",
					entityId: "sensor.four_temperature",
					scheduleEntityId: "schedule.cuisine",
				},
			},
			roomKey: "cuisine",
			size: "tall",
		};

		const next = extractCardFromSection(
			wall([section]),
			"area-cuisine",
			"sensor.frigo_temp",
		);
		const kept = next.cards.find((card) => card.id === "area-cuisine");
		expect(kept?.entityIds).toEqual(["sensor.four_temperature"]);
		// The schedule still belongs to the oven cell, the fridge partners do not.
		expect(kept?.relatedEntityIds).toEqual(["schedule.cuisine"]);

		const fridge = next.cards.find((card) => card.type === "fridge");
		expect(fridge?.relatedEntityIds).toEqual([
			"binary_sensor.frigo_door",
			"switch.frigo_eco",
		]);
	});

	it("seeds the cells of a section saved before cells existed", () => {
		const legacy: CardConfig = {
			id: "area-bureau",
			type: "area",
			entityId: "light.bureau_plafond",
			entityIds: ["light.bureau_plafond", "switch.bureau_prise"],
			title: "Bureau",
			roomKey: "bureau",
			size: "tall",
		};

		const next = extractCardFromSection(
			wall([legacy]),
			"area-bureau",
			"switch.bureau_prise",
		);
		const section = next.cards.find((card) => card.id === "area-bureau");
		// The tile the resolver had not written down yet is not lost.
		expect(section?.entityIds).toEqual(["light.bureau_plafond"]);
		expect(section?.cellSpecs?.["light.bureau_plafond"]).toMatchObject({
			kind: "domain",
			entityId: "light.bureau_plafond",
		});
		expect(section?.cellSpecs?.["switch.bureau_prise"]).toBeUndefined();
		expect(
			next.cards.find((card) => card.entityId === "switch.bureau_prise"),
		).toMatchObject({ type: "switch", size: "button" });
	});

	it("drops the tile where the pointer was and never overlaps another card", () => {
		const section: CardConfig = {
			...salonSection,
			entityIds: ["light.table_salon", "light.lampe_salon"],
			cellSpecs: {
				"light.table_salon": { kind: "domain", entityId: "light.table_salon" },
				"light.lampe_salon": { kind: "domain", entityId: "light.lampe_salon" },
			},
		};
		const state = wall([section]);

		const next = extractCardFromSection(
			state,
			"area-salon",
			"light.lampe_salon",
			{},
			{ x: 5, y: 4 },
		);
		const item = next.layout.find(
			(layoutItem) => layoutItem.i === "light-lampe_salon",
		);
		expect(item?.x).toBe(5);
		// Compaction pulls it over the empty rows, but never below the drop.
		expect(item?.y).toBeLessThanOrEqual(4);
		expectPackableInto(next.layout, DASHBOARD_COLS.lg);
	});

	it("clamps a drop that would leave the grid", () => {
		const state = wall([salonSection]);
		const next = extractCardFromSection(
			state,
			"area-salon",
			"light.table_salon",
			{},
			{ x: 40, y: 2 },
		);
		const item = next.layout.find(
			(layoutItem) => layoutItem.i === "light-table_salon",
		);
		expect(item).toBeDefined();
		expect((item?.x ?? 0) + (item?.w ?? 0)).toBeLessThanOrEqual(
			DASHBOARD_COLS.lg,
		);
	});

	it("refuses a shortcut, a missing cell and a card that is not a section", () => {
		const shortcutSection: CardConfig = {
			...salonSection,
			cellSpecs: {
				"salon-shortcut-eclairage": {
					kind: "shortcut",
					cellId: "salon-shortcut-eclairage",
					entityId: "light.table_salon",
				},
			},
			entityIds: ["light.table_salon"],
		};
		const state = wall([shortcutSection, lightCard]);

		expect(
			extractCardFromSection(state, "area-salon", "salon-shortcut-eclairage"),
		).toBe(state);
		expect(extractCardFromSection(state, "area-salon", "light.missing")).toBe(
			state,
		);
		expect(
			extractCardFromSection(state, "light-salon", "light.lampe_salon"),
		).toBe(state);
	});
});

describe("moving a tile between two sections", () => {
	const salonSection: CardConfig = {
		id: "area-salon",
		type: "area",
		entityId: "light.table_salon",
		entityIds: ["light.table_salon", "sensor.salon_temperature"],
		relatedEntityIds: ["schedule.salon"],
		cellSpecs: {
			"light.table_salon": {
				kind: "domain",
				entityId: "light.table_salon",
				scheduleEntityId: "schedule.salon",
			},
			"sensor.salon_temperature": {
				kind: "domain",
				entityId: "sensor.salon_temperature",
			},
		},
		title: "Salon",
		roomKey: "salon",
		size: "tall",
	};
	const cuisineSection: CardConfig = {
		id: "area-cuisine",
		type: "area",
		entityId: "light.cuisine",
		entityIds: [
			"light.cuisine",
			"sensor.cuisine_temperature",
			"climate.cuisine",
		],
		title: "Cuisine",
		roomKey: "cuisine",
		size: "tall",
		cellSpecs: {
			"light.cuisine": { kind: "domain", entityId: "light.cuisine" },
			"sensor.cuisine_temperature": {
				kind: "domain",
				entityId: "sensor.cuisine_temperature",
			},
			"cuisine-shortcut-eclairage": {
				kind: "shortcut",
				cellId: "cuisine-shortcut-eclairage",
				entityId: "light.cuisine",
				labelOverride: "Éclairage",
			},
			"cuisine-shortcut-chauffage": {
				kind: "shortcut",
				cellId: "cuisine-shortcut-chauffage",
				entityId: "climate.cuisine",
				labelOverride: "Chauffage",
			},
		},
	};
	const twoSections = (): DashboardState => ({
		cards: [salonSection, cuisineSection],
		layout: [
			{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 },
			{ i: "area-cuisine", x: 2, y: 0, w: 2, h: 3 },
		],
		layouts: {
			xs: [
				{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 },
				{ i: "area-cuisine", x: 0, y: 3, w: 2, h: 3 },
			],
		},
	});

	it("lands before the trailing shortcuts of its new section", () => {
		const state = twoSections();
		const next = moveSectionCellToSection(
			state,
			"area-salon",
			"light.table_salon",
			"area-cuisine",
		);
		const target = next.cards.find((card) => card.id === "area-cuisine");
		const source = next.cards.find((card) => card.id === "area-salon");

		expect(target?.entityIds).toEqual([
			"light.cuisine",
			"sensor.cuisine_temperature",
			"light.table_salon",
			"climate.cuisine",
		]);
		expect(target?.cellSpecs?.["light.table_salon"]).toEqual(
			salonSection.cellSpecs?.["light.table_salon"],
		);
		// The source keeps its own cells, minus the one that left.
		expect(source?.entityIds).toEqual(["sensor.salon_temperature"]);
		expect(source?.cellSpecs?.["light.table_salon"]).toBeUndefined();
		// No card is created or removed, and no geometry moves.
		expect(next.cards).toHaveLength(state.cards.length);
		expect(next.layout).toBe(state.layout);
		expect(next.layouts).toBe(state.layouts);
	});

	it("keeps every partner of a composite cell", () => {
		const hubSection: CardConfig = {
			...salonSection,
			id: "area-bureau",
			entityIds: ["sensor.hub_timers"],
			relatedEntityIds: ["media_player.hub"],
			cellSpecs: {
				"sensor.hub_timers": {
					kind: "nest_hub",
					entityId: "sensor.hub_timers",
					timersEntityId: "sensor.hub_timers",
					mediaPlayerEntityId: "media_player.hub",
					alarmsEntityId: "sensor.hub_alarms",
				},
			},
			roomKey: "bureau",
		};
		const state: DashboardState = {
			cards: [hubSection, cuisineSection],
			layout: [
				{ i: "area-bureau", x: 0, y: 0, w: 2, h: 3 },
				{ i: "area-cuisine", x: 2, y: 0, w: 2, h: 3 },
			],
		};

		const next = moveSectionCellToSection(
			state,
			"area-bureau",
			"sensor.hub_timers",
			"area-cuisine",
		);
		const target = next.cards.find((card) => card.id === "area-cuisine");

		expect(target?.cellSpecs?.["sensor.hub_timers"]).toEqual(
			hubSection.cellSpecs?.["sensor.hub_timers"],
		);
		// The players and countdowns follow the display into its new room.
		expect(target?.relatedEntityIds).toEqual(
			expect.arrayContaining(["media_player.hub", "sensor.hub_alarms"]),
		);
	});

	it("wires a display's player into the media room", () => {
		const mediaSection: CardConfig = {
			id: "area-media",
			type: "area",
			entityId: "media_player.salon_tv",
			entityIds: ["media_player.salon_tv"],
			title: "Média",
			roomKey: "media",
			size: "tall",
			cellSpecs: {
				"media_player.salon_tv": {
					kind: "domain",
					entityId: "media_player.salon_tv",
				},
			},
		};
		const hubSection: CardConfig = {
			...salonSection,
			id: "area-bureau",
			entityIds: ["sensor.hub_timers"],
			cellSpecs: {
				"sensor.hub_timers": {
					kind: "nest_hub",
					entityId: "sensor.hub_timers",
					timersEntityId: "sensor.hub_timers",
					mediaPlayerEntityId: "media_player.cuisine",
				},
			},
			roomKey: "bureau",
		};
		const state: DashboardState = {
			cards: [hubSection, mediaSection],
			layout: [
				{ i: "area-bureau", x: 0, y: 0, w: 2, h: 3 },
				{ i: "area-media", x: 2, y: 0, w: 2, h: 3 },
			],
		};

		const next = moveSectionCellToSection(
			state,
			"area-bureau",
			"sensor.hub_timers",
			"area-media",
		);
		expect(
			next.cards.find((card) => card.id === "area-media")?.entityIds,
		).toContain("media_player.cuisine");
	});

	it("leaves the state alone when the move is impossible", () => {
		const state = twoSections();
		expect(
			moveSectionCellToSection(
				state,
				"area-salon",
				"light.table_salon",
				"area-salon",
			),
		).toBe(state);
		expect(
			moveSectionCellToSection(
				state,
				"area-salon",
				"cuisine-shortcut-eclairage",
				"area-cuisine",
			),
		).toBe(state);
		expect(
			moveSectionCellToSection(
				state,
				"area-salon",
				"light.missing",
				"area-cuisine",
			),
		).toBe(state);
		expect(
			moveSectionCellToSection(
				state,
				"missing",
				"light.table_salon",
				"area-cuisine",
			),
		).toBe(state);
	});
});

describe("reordering the tiles of a section", () => {
	/** The order the wall, the room sheet and the media grid draw. */
	const orderOf = (section: CardConfig): string[] =>
		resolveRoomCells(
			roomKeyForCard(section),
			section.entityIds?.length
				? section.entityIds
				: section.entityId
					? [section.entityId]
					: [],
			{},
			section.cellSpecs,
		).map((spec) => spec.cellId ?? spec.entityId);

	const sectionWith = (patch: Partial<CardConfig>): CardConfig => ({
		id: "area-test",
		type: "area",
		entityId: "light.a",
		entityIds: ["light.a"],
		title: "Test",
		size: "tall",
		...patch,
	});

	it("reorders a section saved before cells existed", () => {
		const section = sectionWith({
			entityIds: [
				"light.salon_plafond",
				"switch.salon_prise",
				"sensor.salon_temperature",
			],
			roomKey: "salon",
		});
		const state: DashboardState = {
			cards: [section],
			layout: [{ i: "area-test", x: 0, y: 0, w: 2, h: 3 }],
		};

		const next = reorderSectionCells(
			state,
			"area-test",
			"light.salon_plafond",
			"sensor.salon_temperature",
		);
		const moved = next.cards[0] as CardConfig;

		expect(moved.entityIds).toEqual([
			"switch.salon_prise",
			"sensor.salon_temperature",
			"light.salon_plafond",
		]);
		expect(orderOf(moved)).toEqual([
			"switch.salon_prise",
			"sensor.salon_temperature",
			"light.salon_plafond",
		]);
		// Every tile the section drew before is still drawn.
		expect(moved.cellSpecs?.["sensor.salon_temperature"]).toBeDefined();
		expect(next.layout).toBe(state.layout);
	});

	it("reorders composite cells and keeps their partners", () => {
		const hubSpec: RoomCellSpec = {
			kind: "nest_hub",
			entityId: "sensor.hub_timers",
			timersEntityId: "sensor.hub_timers",
			mediaPlayerEntityId: "media_player.hub",
		};
		const fridgeSpec: RoomCellSpec = {
			kind: "fridge",
			entityId: "sensor.frigo_temp",
			doorEntityId: "binary_sensor.frigo_door",
		};
		const section = sectionWith({
			entityIds: ["sensor.hub_timers", "sensor.frigo_temp", "light.cuisine"],
			cellSpecs: {
				"sensor.hub_timers": hubSpec,
				"sensor.frigo_temp": fridgeSpec,
				"light.cuisine": { kind: "domain", entityId: "light.cuisine" },
			},
			roomKey: "cuisine",
		});
		const state: DashboardState = {
			cards: [section],
			layout: [{ i: "area-test", x: 0, y: 0, w: 2, h: 3 }],
		};

		const next = reorderSectionCells(
			state,
			"area-test",
			"sensor.hub_timers",
			"light.cuisine",
		);
		const moved = next.cards[0] as CardConfig;

		expect(moved.entityIds).toEqual([
			"sensor.frigo_temp",
			"light.cuisine",
			"sensor.hub_timers",
		]);
		expect(orderOf(moved)).toEqual([
			"sensor.frigo_temp",
			"light.cuisine",
			"sensor.hub_timers",
		]);
		// The composite cells keep the readings they draw.
		expect(moved.cellSpecs?.["sensor.hub_timers"]).toEqual(hubSpec);
		expect(moved.cellSpecs?.["sensor.frigo_temp"]).toEqual(fridgeSpec);
	});

	it("reorders the players of the media room", () => {
		const section = sectionWith({
			entityIds: [
				"media_player.salon",
				"media_player.cuisine",
				"media_player.chambre",
			],
			cellSpecs: {
				"media_player.salon": {
					kind: "domain",
					entityId: "media_player.salon",
				},
				"media_player.cuisine": {
					kind: "domain",
					entityId: "media_player.cuisine",
				},
				"media_player.chambre": {
					kind: "domain",
					entityId: "media_player.chambre",
				},
			},
			roomKey: "media",
		});
		const state: DashboardState = {
			cards: [section],
			layout: [{ i: "area-test", x: 0, y: 0, w: 2, h: 3 }],
		};

		const next = reorderSectionCells(
			state,
			"area-test",
			"media_player.salon",
			"media_player.chambre",
		);
		const moved = next.cards[0] as CardConfig;

		// `AuroraMediaSection` reads the players straight off `entityIds`.
		expect(
			moved.entityIds?.filter((id) => id.startsWith("media_player.")),
		).toEqual([
			"media_player.cuisine",
			"media_player.chambre",
			"media_player.salon",
		]);
		expect(orderOf(moved)).toEqual([
			"media_player.cuisine",
			"media_player.chambre",
			"media_player.salon",
		]);
	});

	it("reorders the shortcut cells of a thin kitchen", () => {
		const section = sectionWith({
			entityIds: ["light.cuisine", "sensor.cuisine_temperature"],
			cellSpecs: {
				"light.cuisine": { kind: "domain", entityId: "light.cuisine" },
				"sensor.cuisine_temperature": {
					kind: "domain",
					entityId: "sensor.cuisine_temperature",
				},
				"cuisine-shortcut-eclairage": {
					kind: "shortcut",
					cellId: "cuisine-shortcut-eclairage",
					entityId: "light.cuisine",
					labelOverride: "Éclairage",
				},
				"cuisine-shortcut-chauffage": {
					kind: "shortcut",
					cellId: "cuisine-shortcut-chauffage",
					entityId: "light.cuisine",
					labelOverride: "Chauffage",
				},
			},
			roomKey: "cuisine",
		});
		const state: DashboardState = {
			cards: [section],
			layout: [{ i: "area-test", x: 0, y: 0, w: 2, h: 3 }],
		};
		expect(orderOf(section)).toEqual([
			"light.cuisine",
			"sensor.cuisine_temperature",
			"cuisine-shortcut-eclairage",
			"cuisine-shortcut-chauffage",
		]);

		const next = reorderSectionCells(
			state,
			"area-test",
			"cuisine-shortcut-chauffage",
			"cuisine-shortcut-eclairage",
		);
		const moved = next.cards[0] as CardConfig;

		// A shortcut lives only in the specs: the record carries its new place.
		expect(moved.entityIds).toEqual([
			"light.cuisine",
			"sensor.cuisine_temperature",
		]);
		expect(orderOf(moved)).toEqual([
			"light.cuisine",
			"sensor.cuisine_temperature",
			"cuisine-shortcut-chauffage",
			"cuisine-shortcut-eclairage",
		]);
	});

	it("leaves the state alone for a missing key or the same key twice", () => {
		const section = sectionWith({
			entityIds: ["light.a", "switch.b"],
			cellSpecs: {
				"light.a": { kind: "domain", entityId: "light.a" },
				"switch.b": { kind: "domain", entityId: "switch.b" },
			},
			roomKey: "salon",
		});
		const state: DashboardState = {
			cards: [section],
			layout: [{ i: "area-test", x: 0, y: 0, w: 2, h: 3 }],
		};

		expect(reorderSectionCells(state, "area-test", "light.a", "light.a")).toBe(
			state,
		);
		expect(
			reorderSectionCells(state, "area-test", "light.a", "light.missing"),
		).toBe(state);
		expect(reorderSectionCells(state, "missing", "light.a", "switch.b")).toBe(
			state,
		);
	});
});
