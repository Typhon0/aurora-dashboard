import type { Layout, LayoutItem } from "react-grid-layout";
import { CARD_REGISTRY, type CardConfig, type CardSize } from "./cardRegistry";

export const CARDS_STORAGE_KEY = "aurora-dashboard-cards-v1";
export const LAYOUT_STORAGE_KEY = "aurora-dashboard-layout-v1";
export const RESPONSIVE_LAYOUTS_STORAGE_KEY = "aurora-dashboard-layouts-v1";
export const LAYOUT_MODE_STORAGE_KEY = "aurora-dashboard-layout-mode-v1";

export type LayoutMode = "grid" | "zones";
export const DEFAULT_LAYOUT_MODE: LayoutMode = "grid";

/** Container-width breakpoints, narrowest first in `DASHBOARD_COLS`. */
export const DASHBOARD_BREAKPOINTS = {
	lg: 1100,
	md: 820,
	sm: 540,
	xs: 0,
} as const;

export const DASHBOARD_COLS = {
	lg: 8,
	md: 6,
	sm: 4,
	xs: 2,
} as const;

export type DashboardBreakpoint = keyof typeof DASHBOARD_COLS;

/** Row height and gutter per breakpoint: the kiosk keeps 170px rows. */
export const DASHBOARD_GRID_METRICS: Record<
	DashboardBreakpoint,
	{ rowHeight: number; margin: [number, number] }
> = {
	lg: { rowHeight: 170, margin: [20, 20] },
	md: { rowHeight: 160, margin: [16, 16] },
	sm: { rowHeight: 155, margin: [14, 14] },
	xs: { rowHeight: 148, margin: [12, 12] },
};

export const CARD_SIZES: Record<
	CardSize,
	{ w: number; h: number; minW: number; minH: number }
> = {
	button: { w: 1, h: 1, minW: 1, minH: 1 },
	control: { w: 1, h: 1, minW: 1, minH: 1 },
	widget: { w: 1, h: 1, minW: 1, minH: 1 },
	bigsquare: { w: 2, h: 2, minW: 2, minH: 2 },
	tall: { w: 2, h: 3, minW: 2, minH: 3 },
	xtall: { w: 2, h: 4, minW: 2, minH: 4 },
	feature: { w: 2, h: 1, minW: 2, minH: 1 },
};

export type ResponsiveLayoutsMap = Partial<Record<DashboardBreakpoint, Layout>>;
type NarrowBreakpoint = Exclude<DashboardBreakpoint, "lg">;
const NARROW_BREAKPOINTS: readonly NarrowBreakpoint[] = ["md", "sm", "xs"];

export interface DashboardState {
	cards: CardConfig[];
	layout: Layout;
	layouts?: ResponsiveLayoutsMap;
}

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;

const isCardSize = (value: unknown): value is CardSize =>
	typeof value === "string" && value in CARD_SIZES;

const isCardType = (value: unknown): value is CardConfig["type"] =>
	typeof value === "string" &&
	CARD_REGISTRY.some((entry) => entry.type === value);

const stringList = (value: unknown): string[] | undefined => {
	if (!Array.isArray(value)) return undefined;
	const list = value.filter((item): item is string => typeof item === "string");
	return list.length > 0 ? list : undefined;
};

export function generateAutoLayout(
	cards: Pick<CardConfig, "id" | "size">[],
	cols = 8,
): Layout {
	const colHeights = new Array(cols).fill(0) as number[];
	const layout: LayoutItem[] = [];

	for (const card of cards) {
		const size = CARD_SIZES[card.size] ?? CARD_SIZES.widget;
		// A card wider than the grid would never find a column to sit in.
		const w = Math.min(size.w, cols);
		let bestCol = 0;
		let minH = Number.POSITIVE_INFINITY;

		for (let i = 0; i <= cols - w; i++) {
			const heightInSpan = Math.max(...colHeights.slice(i, i + w));
			if (heightInSpan < minH) {
				minH = heightInSpan;
				bestCol = i;
			}
		}

		layout.push({
			i: card.id,
			x: bestCol,
			y: minH,
			w,
			h: size.h,
			minW: Math.min(size.minW, cols),
			minH: size.minH,
		});

		for (let i = bestCol; i < bestCol + w; i++) {
			colHeights[i] = minH + size.h;
		}
	}

	return layout;
}

/** Sort cards by their `lg` visual reading order `(y, x)`, preserving original index on ties. */
function sortCardsByLayout<T extends Pick<CardConfig, "id" | "size">>(
	cards: readonly T[],
	baseLayout: Layout,
): T[] {
	const posById = new Map(baseLayout.map((item) => [item.i, item]));
	return cards
		.map((card, index) => ({ card, index }))
		.sort((a, b) => {
			const la = posById.get(a.card.id);
			const lb = posById.get(b.card.id);
			if (la && lb) return la.y - lb.y || la.x - lb.x || a.index - b.index;
			if (la) return -1;
			if (lb) return 1;
			return a.index - b.index;
		})
		.map((entry) => entry.card);
}

/**
 * The `lg` layout is the canonical 8-column layout; narrower breakpoints use
 * saved per-breakpoint overrides when present, or pack in `lg` reading order.
 */
export function buildResponsiveLayouts(
	cards: Pick<CardConfig, "id" | "size">[],
	baseLayout: Layout,
	overrides?: ResponsiveLayoutsMap,
): Record<DashboardBreakpoint, Layout> {
	const orderedCards = sortCardsByLayout(cards, baseLayout);
	return {
		lg: baseLayout,
		md: overrides?.md?.length
			? normalizeLayoutForSizes(overrides.md, orderedCards, DASHBOARD_COLS.md)
			: generateAutoLayout(orderedCards, DASHBOARD_COLS.md),
		sm: overrides?.sm?.length
			? normalizeLayoutForSizes(overrides.sm, orderedCards, DASHBOARD_COLS.sm)
			: generateAutoLayout(orderedCards, DASHBOARD_COLS.sm),
		xs: overrides?.xs?.length
			? normalizeLayoutForSizes(overrides.xs, orderedCards, DASHBOARD_COLS.xs)
			: generateAutoLayout(orderedCards, DASHBOARD_COLS.xs),
	};
}

/** Bottom edge of the layout, so a new card never overlaps and never stores Infinity. */
export function placeNewCard(
	layout: Layout,
	config: Pick<CardConfig, "id" | "size">,
	cols: number = DASHBOARD_COLS.lg,
): LayoutItem {
	const bottom = layout.reduce(
		(max, item) => Math.max(max, item.y + item.h),
		0,
	);
	const size = CARD_SIZES[config.size] ?? CARD_SIZES.widget;
	const w = Math.min(size.w, cols);
	return {
		i: config.id,
		x: 0,
		y: bottom,
		w,
		h: size.h,
		minW: Math.min(size.minW, cols),
		minH: size.minH,
	};
}

export function normalizeCards(raw: unknown): CardConfig[] {
	if (!Array.isArray(raw)) return [];
	const cards: CardConfig[] = [];

	for (const item of raw) {
		if (!item || typeof item !== "object") continue;
		const entry = item as Record<string, unknown>;
		if (typeof entry.id !== "string" || !isCardType(entry.type)) continue;
		if (typeof entry.entityId !== "string") continue;

		cards.push({
			id: entry.id,
			type: entry.type,
			entityId: entry.entityId,
			// A room section now holds real cards: only the tall shape has cells
			// big enough for them, so a saved 2×2 is migrated, not preserved.
			size:
				entry.type === "area"
					? "tall"
					: isCardSize(entry.size)
						? entry.size
						: "widget",
			...(typeof entry.title === "string" ? { title: entry.title } : {}),
			...(typeof entry.subtitle === "string"
				? { subtitle: entry.subtitle }
				: {}),
			...(typeof entry.statusEntityId === "string"
				? { statusEntityId: entry.statusEntityId }
				: {}),
			...(typeof entry.targetEntityId === "string"
				? { targetEntityId: entry.targetEntityId }
				: {}),
			...(stringList(entry.entityIds)
				? { entityIds: stringList(entry.entityIds) }
				: {}),
			...(stringList(entry.relatedEntityIds)
				? { relatedEntityIds: stringList(entry.relatedEntityIds) }
				: {}),
		});
	}

	return cards;
}

/**
 * A room section grown to `tall` can land on the card that used to sit under
 * it. Push that card down here, once: react-grid-layout would collapse it on
 * screen but the layout is not persisted again on load, so the wall would jump
 * on every reload.
 */
function separateRoomSections(
	items: LayoutItem[],
	byId: Map<
		string,
		Pick<CardConfig, "id" | "size"> & { type?: CardConfig["type"] }
	>,
): LayoutItem[] {
	const overlaps = (a: LayoutItem, b: LayoutItem) =>
		a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
	const sections = items.filter((item) => byId.get(item.i)?.type === "area");

	for (let pass = 0; pass <= items.length; pass++) {
		let moved = false;
		for (const section of sections) {
			for (const other of items) {
				if (other.i === section.i || !overlaps(section, other)) continue;
				other.y = section.y + section.h;
				moved = true;
			}
		}
		if (!moved) break;
	}

	return items;
}

function normalizeLayoutForSizes(
	raw: unknown,
	cards: (Pick<CardConfig, "id" | "size"> & {
		type?: CardConfig["type"];
	})[],
	cols: number = DASHBOARD_COLS.lg,
): Layout {
	const known = new Set(cards.map((card) => card.id));
	const byId = new Map(cards.map((card) => [card.id, card]));
	const items: LayoutItem[] = [];

	if (Array.isArray(raw)) {
		for (const item of raw) {
			if (!item || typeof item !== "object") continue;
			const entry = item as Record<string, unknown>;
			if (typeof entry.i !== "string" || !known.has(entry.i)) continue;
			if (
				!["x", "y", "w", "h"].every(
					(key) =>
						typeof entry[key] === "number" && Number.isFinite(entry[key]),
				)
			) {
				continue;
			}
			const card = byId.get(entry.i);
			// Room sections keep the user's x/y/w but never a height that clips
			// their cards: the tall minimum is the floor, at every breakpoint.
			const roomSection = card?.type === "area";
			const size = roomSection
				? CARD_SIZES.tall
				: CARD_SIZES[card?.size ?? "widget"];
			const w = Math.min(Math.max(1, Math.round(entry.w as number)), cols);
			const x = Math.min(
				Math.max(0, Math.round(entry.x as number)),
				Math.max(0, cols - w),
			);
			const y = Math.max(0, Math.round(entry.y as number));
			const h = Math.max(size.minH, Math.round(entry.h as number));
			items.push({
				i: entry.i,
				x,
				y,
				w,
				h,
				minW: Math.min(size.minW, cols),
				minH: size.minH,
			});
		}
	}

	if (items.length === 0 && cards.length > 0) {
		return generateAutoLayout(cards, cols);
	}

	for (const card of cards) {
		if (!items.some((item) => item.i === card.id)) {
			items.push(placeNewCard(items, card, cols));
		}
	}

	return separateRoomSections(items, byId);
}

export function normalizeLayout(
	raw: unknown,
	cards: CardConfig[],
	cols: number = DASHBOARD_COLS.lg,
): Layout {
	return normalizeLayoutForSizes(raw, cards, cols);
}

function cleanResponsiveOverrides(
	layouts: ResponsiveLayoutsMap | undefined,
): ResponsiveLayoutsMap | undefined {
	if (!layouts) return undefined;
	const cleaned: ResponsiveLayoutsMap = {};
	for (const bp of NARROW_BREAKPOINTS) {
		const bpLayout = layouts[bp];
		if (bpLayout && bpLayout.length > 0) {
			cleaned[bp] = bpLayout;
		}
	}
	return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function loadDashboard(
	storage: StorageReader,
	defaults: CardConfig[] = [],
): DashboardState {
	let cards: CardConfig[] = defaults;
	let rawLayout: unknown = [];
	let rawOverrides: Record<string, unknown> | undefined;

	try {
		const savedCards = storage.getItem(CARDS_STORAGE_KEY);
		if (savedCards) cards = normalizeCards(JSON.parse(savedCards));
	} catch (error) {
		console.error("Failed to load cards config", error);
	}

	try {
		const savedLayout = storage.getItem(LAYOUT_STORAGE_KEY);
		if (savedLayout) rawLayout = JSON.parse(savedLayout);
	} catch (error) {
		console.error("Failed to load layout", error);
	}

	try {
		const savedOverrides = storage.getItem(RESPONSIVE_LAYOUTS_STORAGE_KEY);
		if (savedOverrides) {
			const parsed = JSON.parse(savedOverrides);
			if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
				rawOverrides = parsed as Record<string, unknown>;
			}
		}
	} catch (error) {
		console.error("Failed to load responsive layouts", error);
	}

	const layout = normalizeLayout(rawLayout, cards, DASHBOARD_COLS.lg);
	const orderedCards = sortCardsByLayout(cards, layout);
	const overrides: ResponsiveLayoutsMap = {};
	if (rawOverrides) {
		for (const bp of NARROW_BREAKPOINTS) {
			const candidate = rawOverrides[bp];
			if (Array.isArray(candidate) && candidate.length > 0) {
				const normalized = normalizeLayoutForSizes(
					candidate,
					orderedCards,
					DASHBOARD_COLS[bp],
				);
				if (normalized.length > 0) {
					overrides[bp] = normalized;
				}
			}
		}
	}

	const cleaned = cleanResponsiveOverrides(overrides);
	return cleaned ? { cards, layout, layouts: cleaned } : { cards, layout };
}

export function saveDashboard(
	storage: StorageWriter,
	state: DashboardState,
): boolean {
	try {
		storage.setItem(CARDS_STORAGE_KEY, JSON.stringify(state.cards));
		storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(state.layout));
		const overrides = cleanResponsiveOverrides(state.layouts);
		storage.setItem(
			RESPONSIVE_LAYOUTS_STORAGE_KEY,
			JSON.stringify(overrides ?? {}),
		);
		return true;
	} catch {
		return false;
	}
}

export function addCardToDashboard(
	state: DashboardState,
	config: CardConfig,
): DashboardState {
	if (state.cards.some((card) => card.id === config.id)) {
		return state;
	}
	const nextLayouts = cleanResponsiveOverrides(
		state.layouts
			? Object.fromEntries(
					NARROW_BREAKPOINTS.flatMap((bp) => {
						const bpLayout = state.layouts?.[bp];
						return bpLayout
							? [
									[
										bp,
										[
											...bpLayout,
											placeNewCard(bpLayout, config, DASHBOARD_COLS[bp]),
										],
									],
								]
							: [];
					}),
				)
			: undefined,
	);
	return {
		cards: [...state.cards, config],
		layout: [...state.layout, placeNewCard(state.layout, config)],
		...(nextLayouts ? { layouts: nextLayouts } : {}),
	};
}

export function normalizeLayoutMode(raw: unknown): LayoutMode {
	return raw === "zones" ? "zones" : DEFAULT_LAYOUT_MODE;
}

export function loadLayoutMode(storage: StorageReader): LayoutMode {
	try {
		return normalizeLayoutMode(storage.getItem(LAYOUT_MODE_STORAGE_KEY));
	} catch {
		return DEFAULT_LAYOUT_MODE;
	}
}

export function saveLayoutMode(
	storage: StorageWriter,
	mode: LayoutMode,
): boolean {
	try {
		storage.setItem(LAYOUT_MODE_STORAGE_KEY, mode);
		return true;
	} catch {
		return false;
	}
}

export function removeCardFromDashboard(
	state: DashboardState,
	cardId: string,
): DashboardState {
	const nextLayouts = cleanResponsiveOverrides(
		state.layouts
			? Object.fromEntries(
					NARROW_BREAKPOINTS.flatMap((bp) => {
						const bpLayout = state.layouts?.[bp];
						return bpLayout
							? [[bp, bpLayout.filter((item) => item.i !== cardId)]]
							: [];
					}),
				)
			: undefined,
	);
	return {
		cards: state.cards.filter((card) => card.id !== cardId),
		layout: state.layout.filter((item) => item.i !== cardId),
		...(nextLayouts ? { layouts: nextLayouts } : {}),
	};
}

/** Update the canonical `lg` layout or a specific narrower breakpoint override. */
export function updateDashboardLayout(
	state: DashboardState,
	breakpoint: DashboardBreakpoint,
	nextLayout: Layout,
): DashboardState {
	if (breakpoint === "lg") {
		return {
			...state,
			layout: normalizeLayout(nextLayout, state.cards, DASHBOARD_COLS.lg),
		};
	}
	const normalized = normalizeLayout(
		nextLayout,
		state.cards,
		DASHBOARD_COLS[breakpoint],
	);
	const nextLayouts = cleanResponsiveOverrides({
		...state.layouts,
		[breakpoint]: normalized,
	});
	return {
		cards: state.cards,
		layout: state.layout,
		...(nextLayouts ? { layouts: nextLayouts } : {}),
	};
}

/** Reset the canonical `lg` layout and clear per-breakpoint overrides. */
export function resetDashboardLayout(state: DashboardState): DashboardState {
	return {
		cards: state.cards,
		layout: generateAutoLayout(state.cards, DASHBOARD_COLS.lg),
	};
}
