import type { Layout, LayoutItem } from "react-grid-layout";
import { CARD_REGISTRY, type CardConfig, type CardSize } from "./cardRegistry";

export const CARDS_STORAGE_KEY = "aurora-dashboard-cards-v1";
export const LAYOUT_STORAGE_KEY = "aurora-dashboard-layout-v1";
export const LAYOUT_MODE_STORAGE_KEY = "aurora-dashboard-layout-mode-v1";

export type LayoutMode = "grid" | "zones";
export const DEFAULT_LAYOUT_MODE: LayoutMode = "grid";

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

export interface DashboardState {
	cards: CardConfig[];
	layout: Layout;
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
		let bestCol = 0;
		let minH = Number.POSITIVE_INFINITY;

		for (let i = 0; i <= cols - size.w; i++) {
			const heightInSpan = Math.max(...colHeights.slice(i, i + size.w));
			if (heightInSpan < minH) {
				minH = heightInSpan;
				bestCol = i;
			}
		}

		layout.push({ i: card.id, x: bestCol, y: minH, ...size });

		for (let i = bestCol; i < bestCol + size.w; i++) {
			colHeights[i] = minH + size.h;
		}
	}

	return layout;
}

/** Bottom edge of the layout, so a new card never overlaps and never stores Infinity. */
export function placeNewCard(layout: Layout, config: CardConfig): LayoutItem {
	const bottom = layout.reduce(
		(max, item) => Math.max(max, item.y + item.h),
		0,
	);
	return { i: config.id, x: 0, y: bottom, ...CARD_SIZES[config.size] };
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
			size: isCardSize(entry.size) ? entry.size : "widget",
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

export function normalizeLayout(raw: unknown, cards: CardConfig[]): Layout {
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
			const size = CARD_SIZES[byId.get(entry.i)?.size ?? "widget"];
			items.push({
				i: entry.i,
				x: entry.x as number,
				y: entry.y as number,
				w: entry.w as number,
				h: entry.h as number,
				minW: size.minW,
				minH: size.minH,
			});
		}
	}

	if (items.length === 0 && cards.length > 0) {
		return generateAutoLayout(cards);
	}

	for (const card of cards) {
		if (!items.some((item) => item.i === card.id)) {
			items.push(placeNewCard(items, card));
		}
	}

	return items;
}

export function loadDashboard(
	storage: StorageReader,
	defaults: CardConfig[] = [],
): DashboardState {
	let cards: CardConfig[] = defaults;
	let rawLayout: unknown = [];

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

	return { cards, layout: normalizeLayout(rawLayout, cards) };
}

export function saveDashboard(
	storage: StorageWriter,
	state: DashboardState,
): void {
	storage.setItem(CARDS_STORAGE_KEY, JSON.stringify(state.cards));
	storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(state.layout));
}

export function addCardToDashboard(
	state: DashboardState,
	config: CardConfig,
): DashboardState {
	if (state.cards.some((card) => card.id === config.id)) {
		return state;
	}
	return {
		cards: [...state.cards, config],
		layout: [...state.layout, placeNewCard(state.layout, config)],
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

export function saveLayoutMode(storage: StorageWriter, mode: LayoutMode): void {
	storage.setItem(LAYOUT_MODE_STORAGE_KEY, mode);
}

export function removeCardFromDashboard(
	state: DashboardState,
	cardId: string,
): DashboardState {
	return {
		cards: state.cards.filter((card) => card.id !== cardId),
		layout: state.layout.filter((item) => item.i !== cardId),
	};
}
