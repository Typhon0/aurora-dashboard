import { describe, expect, it } from "vitest";
import type { CardConfig } from "@/lib/cardRegistry";
import { buildDashboardFromEntities } from "@/lib/dashboardBuilder";
import {
	addCardToDashboard,
	generateAutoLayout,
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
});
