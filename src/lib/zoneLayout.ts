import type { LayoutItem } from "react-grid-layout";
import type { CardConfig, CardSize } from "./cardRegistry";
import { CARD_SIZES } from "./dashboardStorage";

export type ZoneRole = "sidebar" | "main" | "footer";
export type ZoneBreakpoint = "wide" | "medium" | "narrow";

export interface ZoneArea {
	id: string;
	zone: ZoneRole;
	size: CardSize;
}

const SIDEBAR_TYPES = new Set<CardConfig["type"]>([
	"status_list",
	"weather",
	"alarm",
	"lock",
	"family",
]);

const FOOTER_TYPES = new Set<CardConfig["type"]>([
	"actions",
	"scene",
	"trigger",
]);

const BREAKPOINT_CONFIG: Record<
	ZoneBreakpoint,
	{ totalCols: number; sidebarCols: number }
> = {
	wide: { totalCols: 8, sidebarCols: 2 },
	medium: { totalCols: 6, sidebarCols: 2 },
	narrow: { totalCols: 2, sidebarCols: 2 },
};

/** Maps a card type to its named dashboard zone. */
export function classifyCardZone(card: Pick<CardConfig, "type">): ZoneRole {
	if (SIDEBAR_TYPES.has(card.type)) return "sidebar";
	if (FOOTER_TYPES.has(card.type)) return "footer";
	return "main";
}

/** Resolves container width in pixels to a zone layout breakpoint. */
export function breakpointForWidth(width: number): ZoneBreakpoint {
	if (width >= 1100) return "wide";
	if (width >= 768) return "medium";
	return "narrow";
}

function resolveBreakpoint(breakpoint: string): ZoneBreakpoint {
	if (
		breakpoint === "wide" ||
		breakpoint === "medium" ||
		breakpoint === "narrow"
	) {
		return breakpoint;
	}
	return "wide";
}

function packRows(
	areas: ZoneArea[],
	startCol: number,
	cols: number,
	startY: number,
): { items: LayoutItem[]; bottom: number } {
	const colHeights = new Array(cols).fill(startY) as number[];
	const items: LayoutItem[] = [];

	for (const area of areas) {
		const spec = CARD_SIZES[area.size] ?? CARD_SIZES.widget;
		const w = Math.min(spec.w, cols);
		const h = spec.h;

		let bestCol = 0;
		let minY = Number.POSITIVE_INFINITY;
		for (let i = 0; i <= cols - w; i++) {
			const spanY = Math.max(...colHeights.slice(i, i + w));
			if (spanY < minY) {
				minY = spanY;
				bestCol = i;
			}
		}

		items.push({
			i: area.id,
			x: startCol + bestCol,
			y: minY,
			w,
			h,
			minW: Math.min(spec.minW, cols),
			minH: spec.minH,
		});

		for (let i = bestCol; i < bestCol + w; i++) {
			colHeights[i] = minY + h;
		}
	}

	const bottom = colHeights.length > 0 ? Math.max(...colHeights) : startY;
	return { items, bottom };
}

/**
 * Deterministic, non-overlapping zone planner for wide/medium/narrow screens.
 * Unknown breakpoints fall back to "wide".
 */
export function planZones(
	areas: ZoneArea[],
	breakpoint: ZoneBreakpoint | string = "wide",
): LayoutItem[] {
	if (areas.length === 0) return [];

	const bp = resolveBreakpoint(breakpoint);
	const { totalCols, sidebarCols } = BREAKPOINT_CONFIG[bp];

	const sidebarAreas = areas.filter((a) => a.zone === "sidebar");
	const mainAreas = areas.filter((a) => a.zone === "main");
	const footerAreas = areas.filter((a) => a.zone === "footer");

	if (bp === "narrow") {
		const sidebar = packRows(sidebarAreas, 0, totalCols, 0);
		const main = packRows(mainAreas, 0, totalCols, sidebar.bottom);
		const footer = packRows(footerAreas, 0, totalCols, main.bottom);
		return [...sidebar.items, ...main.items, ...footer.items];
	}

	const contentCols = totalCols - sidebarCols;
	const sidebar = packRows(sidebarAreas, 0, sidebarCols, 0);
	const main = packRows(mainAreas, sidebarCols, contentCols, 0);
	const footer = packRows(footerAreas, sidebarCols, contentCols, main.bottom);

	const contentBottom = Math.max(main.bottom, footer.bottom);
	if (sidebar.items.length > 0 && contentBottom > sidebar.bottom) {
		const last = sidebar.items[sidebar.items.length - 1];
		last.h = contentBottom - last.y;
	}

	return [...sidebar.items, ...main.items, ...footer.items];
}
