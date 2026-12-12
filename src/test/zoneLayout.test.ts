import type { LayoutItem } from "react-grid-layout";
import { describe, expect, it } from "vitest";
import {
	DEFAULT_LAYOUT_MODE,
	LAYOUT_MODE_STORAGE_KEY,
	loadLayoutMode,
	normalizeLayoutMode,
	saveLayoutMode,
} from "@/lib/dashboardStorage";
import {
	breakpointForWidth,
	classifyCardZone,
	planZones,
	type ZoneArea,
} from "@/lib/zoneLayout";

function overlaps(a: LayoutItem, b: LayoutItem): boolean {
	return (
		a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
	);
}

function assertNoOverlaps(items: LayoutItem[]) {
	for (let i = 0; i < items.length; i++) {
		for (let j = i + 1; j < items.length; j++) {
			expect(overlaps(items[i], items[j])).toBe(false);
		}
	}
}

const sampleAreas: ZoneArea[] = [
	{ id: "status", zone: "sidebar", size: "tall" },
	{ id: "weather", zone: "sidebar", size: "bigsquare" },
	{ id: "salon", zone: "main", size: "bigsquare" },
	{ id: "cuisine", zone: "main", size: "bigsquare" },
	{ id: "chambre", zone: "main", size: "bigsquare" },
	{ id: "bureau", zone: "main", size: "bigsquare" },
	{ id: "actions", zone: "footer", size: "feature" },
];

describe("planZones", () => {
	it("produces non-overlapping rectangles across wide, medium, and narrow", () => {
		for (const bp of ["wide", "medium", "narrow"] as const) {
			const layout = planZones(sampleAreas, bp);
			expect(layout).toHaveLength(sampleAreas.length);
			assertNoOverlaps(layout);
		}
	});

	it("pins the sidebar on the left and spans all content rows on wide and medium", () => {
		for (const bp of ["wide", "medium"] as const) {
			const layout = planZones(sampleAreas, bp);
			const sidebar = layout.filter((item) =>
				["status", "weather"].includes(item.i),
			);
			const content = layout.filter(
				(item) => !["status", "weather"].includes(item.i),
			);
			const maxContentBottom = Math.max(
				...content.map((item) => item.y + item.h),
			);
			const maxSidebarBottom = Math.max(
				...sidebar.map((item) => item.y + item.h),
			);

			for (const item of sidebar) {
				expect(item.x).toBe(0);
				expect(item.x + item.w).toBeLessThanOrEqual(2);
			}
			for (const item of content) {
				expect(item.x).toBeGreaterThanOrEqual(2);
			}
			expect(maxSidebarBottom).toBeGreaterThanOrEqual(maxContentBottom);
		}
	});

	it("stacks sidebar, main, and footer in 2 columns on narrow", () => {
		const layout = planZones(sampleAreas, "narrow");
		const byId = new Map(layout.map((item) => [item.i, item]));
		const weatherBottom =
			(byId.get("weather")?.y ?? 0) + (byId.get("weather")?.h ?? 0);
		const salonY = byId.get("salon")?.y ?? 0;
		const actionsY = byId.get("actions")?.y ?? 0;

		for (const item of layout) {
			expect(item.x + item.w).toBeLessThanOrEqual(2);
		}
		expect(salonY).toBeGreaterThanOrEqual(weatherBottom);
		expect(actionsY).toBeGreaterThan(salonY);
	});

	it("falls back to wide for an unknown breakpoint", () => {
		const wide = planZones(sampleAreas, "wide");
		const unknown = planZones(sampleAreas, "ultrawide");
		expect(unknown).toEqual(wide);
	});

	it("returns an empty array for empty input", () => {
		expect(planZones([], "wide")).toEqual([]);
	});

	it("classifies card types and widths into zones and breakpoints", () => {
		expect(classifyCardZone({ type: "status_list" })).toBe("sidebar");
		expect(classifyCardZone({ type: "weather" })).toBe("sidebar");
		expect(classifyCardZone({ type: "actions" })).toBe("footer");
		expect(classifyCardZone({ type: "area" })).toBe("main");

		expect(breakpointForWidth(1600)).toBe("wide");
		expect(breakpointForWidth(900)).toBe("medium");
		expect(breakpointForWidth(480)).toBe("narrow");
	});
});

describe("layoutMode storage", () => {
	it("defaults to grid and persists zones", () => {
		expect(DEFAULT_LAYOUT_MODE).toBe("grid");
		expect(normalizeLayoutMode("zones")).toBe("zones");
		expect(normalizeLayoutMode("bogus")).toBe("grid");

		const map = new Map<string, string>();
		const storage = {
			getItem: (k: string) => map.get(k) ?? null,
			setItem: (k: string, v: string) => void map.set(k, v),
		};

		expect(loadLayoutMode(storage)).toBe("grid");
		saveLayoutMode(storage, "zones");
		expect(map.get(LAYOUT_MODE_STORAGE_KEY)).toBe("zones");
		expect(loadLayoutMode(storage)).toBe("zones");
	});
});
