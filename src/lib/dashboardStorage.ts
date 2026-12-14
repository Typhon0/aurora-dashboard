import type { HassEntity } from "home-assistant-js-websocket";
import type { Layout, LayoutItem } from "react-grid-layout";
import { verticalCompactor } from "react-grid-layout";
import {
	CARD_REGISTRY,
	type CardConfig,
	type CardSize,
	getCardRegistryEntry,
	type RoomCellKind,
	type RoomCellSpec,
} from "./cardRegistry";
import {
	resolveRoomCells,
	specForStandaloneCard,
	toCellSpecRecord,
} from "./roomCellSpecs";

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

/**
 * Row height and gutter per breakpoint. The kiosk needs the whole wall on one
 * 1920×1080 screen: two `tall` rows at 142px + two 16px gutters (458px each)
 * fit under the header, where 170px rows pushed the second row off-screen.
 */
export const DASHBOARD_GRID_METRICS: Record<
	DashboardBreakpoint,
	{ rowHeight: number; margin: [number, number] }
> = {
	lg: { rowHeight: 142, margin: [16, 16] },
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

const numberPair = (value: unknown): [number, number] | undefined => {
	if (!Array.isArray(value) || value.length !== 2) return undefined;
	const [start, end] = value;
	if (typeof start !== "number" || typeof end !== "number") return undefined;
	return [start, end];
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

const ROOM_CELL_KINDS: RoomCellKind[] = [
	"domain",
	"water_heater",
	"ev_charger",
	"vehicle_cell",
	"fridge",
	"nest_hub",
	"person",
	"group_light",
	"shortcut",
];

const isRoomCellKind = (value: unknown): value is RoomCellKind =>
	typeof value === "string" && ROOM_CELL_KINDS.includes(value as RoomCellKind);

/** Partner entities of a composite cell that are plain entity ids. */
const CELL_PARTNER_KEYS = [
	"mediaPlayerEntityId",
	"timersEntityId",
	"alarmsEntityId",
	"alarmVolumeEntityId",
	"dndSwitchEntityId",
	"rebootButtonEntityId",
] as const;

/**
 * Cells are declarative, so a saved dashboard keeps its composite cards across
 * reloads. Anything malformed is dropped: a cell without a kind or an entity is
 * worth its fallback tile, not a crash.
 */
export function normalizeCellSpecs(
	raw: unknown,
): Record<string, RoomCellSpec> | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const specs: Record<string, RoomCellSpec> = {};
	for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
		if (!value || typeof value !== "object") continue;
		const entry = value as Record<string, unknown>;
		if (!isRoomCellKind(entry.kind)) continue;
		if (typeof entry.entityId !== "string" || entry.entityId === "") continue;
		const spec: RoomCellSpec = {
			...(entry as unknown as RoomCellSpec),
			kind: entry.kind,
			entityId: entry.entityId,
		};
		// A saved spec reaches the cards as-is: a string where a list belongs
		// would make `groupEntityIds` iterate characters, so only real lists
		// survive the round trip.
		const entityIds = stringList(entry.entityIds);
		if (entityIds) spec.entityIds = entityIds;
		else delete spec.entityIds;
		const secondary = stringList(entry.secondaryEntityIds);
		if (secondary) spec.secondaryEntityIds = secondary;
		else delete spec.secondaryEntityIds;
		// A smart display keeps its partners: a saved hub must still find its
		// player, its timers and its settings after a reload.
		for (const key of CELL_PARTNER_KEYS) {
			const value = entry[key];
			if (typeof value === "string" && value !== "") spec[key] = value;
			else delete spec[key];
		}
		const lockedHours = numberPair(entry.lockedHours);
		if (lockedHours) spec.lockedHours = lockedHours;
		else delete spec.lockedHours;
		if (spec.gender !== "m" && spec.gender !== "f") delete spec.gender;
		specs[key] = spec;
	}
	return Object.keys(specs).length > 0 ? specs : undefined;
}

/** The room a saved area card belongs to, from its id when not stored. */
export function roomKeyForCard(
	config: Pick<CardConfig, "id" | "roomKey">,
): string | undefined {
	if (config.roomKey) return config.roomKey;
	const prefix = "area-";
	return config.id.startsWith(prefix) && config.id.length > prefix.length
		? config.id.slice(prefix.length)
		: undefined;
}

/** Composite cards a section cannot absorb: they own their own wall space. */
const NON_ABSORBABLE_TYPES = new Set<CardConfig["type"]>([
	"area",
	"entities",
	"actions",
	"status_list",
	"family",
]);

/**
 * Whether a standalone card has something a section can draw. A widget with no
 * Home Assistant entity (an entityless clock, an empty calendar) would land as
 * an empty cell, so it stays on the grid.
 */
export function canDropCardIntoSection(
	card: Pick<CardConfig, "type" | "entityId">,
): boolean {
	if (NON_ABSORBABLE_TYPES.has(card.type)) return false;
	return Boolean(card.entityId) && card.entityId.includes(".");
}

/** Every partner slot a cell may read, so a section keeps them all. */
const CELL_REFERENCE_KEYS = [
	...CELL_PARTNER_KEYS,
	"temperatureSensorId",
	"chargingBinaryId",
	"targetNumberId",
	"powerEntityId",
	"statusEntityId",
	"toggleEntityId",
	"currentLimitEntityId",
	"doorEntityId",
	"ecoSwitchEntityId",
	"trackerEntityId",
	"lastChangedEntityId",
	"scheduleEntityId",
	"tapTargetEntityId",
	"startScriptEntityId",
	"lockEntityId",
	"leaveScriptEntityId",
] as const;

/** Whether a cell already draws `entityId`, as its face or as a partner. */
function specReferencesEntity(spec: RoomCellSpec, entityId: string): boolean {
	if (spec.entityId === entityId || spec.cellId === entityId) return true;
	if (spec.entityIds?.includes(entityId)) return true;
	if (spec.secondaryEntityIds?.includes(entityId)) return true;
	return CELL_REFERENCE_KEYS.some((key) => spec[key] === entityId);
}

/** Whether a cell already owns the entity a dropped card is about. */
function specOwnsPrimary(spec: RoomCellSpec, entityId: string): boolean {
	return (
		spec.entityId === entityId ||
		spec.cellId === entityId ||
		spec.timersEntityId === entityId ||
		spec.mediaPlayerEntityId === entityId
	);
}

/** React identity of a cell: a shortcut points at an entity but is its own cell. */
const cellKeyOf = (spec: RoomCellSpec): string => spec.cellId ?? spec.entityId;

/** The section's own tiles, whether it stores `entityIds` or only `entityId`. */
function sectionEntityIds(
	section: Pick<CardConfig, "entityId" | "entityIds">,
): string[] {
	if (section.entityIds?.length) return [...section.entityIds];
	return section.entityId ? [section.entityId] : [];
}

/** Whether `entityId` only feeds a trailing shortcut cell of the section. */
function isShortcutPlaceholder(
	entityId: string,
	specs: Record<string, RoomCellSpec>,
): boolean {
	const own = specs[entityId];
	if (own) return own.kind === "shortcut";
	return Object.values(specs).some(
		(spec) => spec.kind === "shortcut" && spec.entityId === entityId,
	);
}

/**
 * The cells a section should carry before one is edited. A section saved before
 * cells existed draws its tiles from the room key alone, so they are resolved
 * (and completed with a plain domain cell) first: editing one cell must never
 * drop the tiles the resolver had not written down yet.
 */
function seedSectionCells(
	section: Pick<
		CardConfig,
		"cellSpecs" | "entityId" | "entityIds" | "id" | "roomKey"
	>,
	allEntities: Record<string, HassEntity>,
): Record<string, RoomCellSpec> {
	const entityIds = sectionEntityIds(section);
	if (section.cellSpecs && Object.keys(section.cellSpecs).length > 0) {
		return { ...section.cellSpecs };
	}
	const seeded =
		toCellSpecRecord(
			resolveRoomCells(roomKeyForCard(section), entityIds, allEntities),
		) ?? {};
	const specs: Record<string, RoomCellSpec> = { ...seeded };
	for (const entityId of entityIds) {
		if (
			Object.values(specs).some((spec) => specReferencesEntity(spec, entityId))
		) {
			continue;
		}
		specs[entityId] = { kind: "domain", entityId };
	}
	return specs;
}

/** The cell a key names, falling back to the entity a legacy section lists. */
function specForCellKey(
	specs: Record<string, RoomCellSpec>,
	section: Pick<CardConfig, "entityId" | "entityIds">,
	cellKey: string,
): RoomCellSpec | undefined {
	const direct = specs[cellKey];
	if (direct) return direct;
	return sectionEntityIds(section).includes(cellKey)
		? { kind: "domain", entityId: cellKey }
		: undefined;
}

/** Every entity a cell may have written into its section. */
function partnerIdsOf(spec: RoomCellSpec): string[] {
	const ids = [
		spec.entityId,
		...(spec.entityIds ?? []),
		...(spec.secondaryEntityIds ?? []),
	];
	for (const key of CELL_REFERENCE_KEYS) {
		const value = spec[key];
		if (typeof value === "string" && value !== "") ids.push(value);
	}
	return [...new Set(ids)];
}

/**
 * A section after one of its cells left it. Only the ids that cell itself put
 * in `entityIds` leave with it: a media room keeps its players in the same
 * list, and an entity another cell still draws stays put. The section itself is
 * always kept, even when nothing is left to draw in it.
 */
function sectionWithoutCell(
	section: CardConfig,
	specs: Record<string, RoomCellSpec>,
	cellKey: string,
): CardConfig {
	const removed = specs[cellKey];
	const nextSpecs: Record<string, RoomCellSpec> = {};
	for (const [key, spec] of Object.entries(specs)) {
		if (key !== cellKey) nextSpecs[key] = spec;
	}
	const survivors = Object.values(nextSpecs);
	const stillDrawn = (entityId: string) =>
		survivors.some((spec) => specReferencesEntity(spec, entityId));

	const owned = new Set(
		removed
			? [
					removed.entityId,
					...(removed.entityIds ?? []),
					...(removed.secondaryEntityIds ?? []),
				]
			: [cellKey],
	);
	const referenced = removed ? partnerIdsOf(removed) : [cellKey];
	const nextEntityIds = sectionEntityIds(section).filter(
		(entityId) => !owned.has(entityId) || stillDrawn(entityId),
	);
	const nextRelatedEntityIds = (section.relatedEntityIds ?? []).filter(
		(entityId) => !referenced.includes(entityId) || stillDrawn(entityId),
	);

	const next: CardConfig = {
		...section,
		entityIds: nextEntityIds,
		entityId: nextEntityIds[0] ?? "",
		cellSpecs: nextSpecs,
	};
	if (nextRelatedEntityIds.length > 0) {
		next.relatedEntityIds = nextRelatedEntityIds;
	} else {
		delete next.relatedEntityIds;
	}
	return next;
}

/** A card id the wall does not use yet, derived from the entity it draws. */
function baseCardId(entityId: string): string {
	return (
		entityId
			.replace(/\./g, "-")
			.replace(/[^a-zA-Z0-9_-]+/g, "-")
			.replace(/^-+|-+$/g, "") || "card"
	);
}

function uniqueCardId(state: DashboardState, entityId: string): string {
	const seed = baseCardId(entityId);
	let candidate = seed;
	let suffix = 2;
	while (state.cards.some((card) => card.id === candidate)) {
		candidate = `${seed}-${suffix}`;
		suffix += 1;
	}
	return candidate;
}

/** Every saved breakpoint override, with one more card packed into it. */
function addToBreakpointOverrides(
	layouts: ResponsiveLayoutsMap | undefined,
	config: CardConfig,
): ResponsiveLayoutsMap | undefined {
	if (!layouts) return undefined;
	return cleanResponsiveOverrides(
		Object.fromEntries(
			NARROW_BREAKPOINTS.flatMap((bp) => {
				const bpLayout = layouts[bp];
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
		),
	);
}

/**
 * Move one standalone card into a room section. The section keeps its geometry
 * and its existing cells; the card becomes a cell (a composite one when its
 * type owns several entities) and leaves `cards`, `layout` and every saved
 * breakpoint override behind.
 */
export function moveCardIntoSection(
	state: DashboardState,
	sourceCardId: string,
	targetSectionId: string,
	allEntities: Record<string, HassEntity> = {},
): DashboardState {
	const sourceCard = state.cards.find((card) => card.id === sourceCardId);
	const targetSection = state.cards.find((card) => card.id === targetSectionId);
	if (
		!sourceCard ||
		!targetSection ||
		sourceCardId === targetSectionId ||
		targetSection.type !== "area" ||
		!canDropCardIntoSection(sourceCard)
	) {
		return state;
	}

	const existingEntityIds = targetSection.entityIds?.length
		? [...targetSection.entityIds]
		: targetSection.entityId
			? [targetSection.entityId]
			: [];
	const existingSpecs = targetSection.cellSpecs ?? {};
	const roomKey = roomKeyForCard(targetSection);

	// A composite card keeps its partners; anything else becomes a domain cell
	// that still carries the card's own title and heating link.
	const droppedSpec: RoomCellSpec = specForStandaloneCard(
		sourceCard.type,
		sourceCard.entityId,
		sourceCard.relatedEntityIds,
		sourceCard.title,
	) ?? {
		kind: "domain",
		entityId: sourceCard.entityId,
		...(sourceCard.title?.trim()
			? { labelOverride: sourceCard.title.trim() }
			: {}),
		...(sourceCard.statusEntityId
			? { scheduleEntityId: sourceCard.statusEntityId }
			: {}),
		...(sourceCard.targetEntityId
			? { tapTargetEntityId: sourceCard.targetEntityId }
			: {}),
	};

	// A section already drawing this entity keeps the richer saved cell.
	const alreadyDrawn =
		existingEntityIds.includes(sourceCard.entityId) ||
		Object.values(existingSpecs).some((spec) =>
			specOwnsPrimary(spec, sourceCard.entityId),
		);

	const nextEntityIds = [...existingEntityIds];
	if (!existingEntityIds.includes(sourceCard.entityId)) {
		// A shortcut is a visible cell of its own: the dropped card goes before
		// the trailing ones so it is never hidden behind them.
		let insertAt = nextEntityIds.length;
		while (
			insertAt > 0 &&
			isShortcutPlaceholder(
				nextEntityIds[insertAt - 1] as string,
				existingSpecs,
			)
		) {
			insertAt -= 1;
		}
		nextEntityIds.splice(insertAt, 0, sourceCard.entityId);
	}

	// The media room reads its players from the section's own entity ids.
	if (roomKey === "media" && droppedSpec.mediaPlayerEntityId) {
		if (!nextEntityIds.includes(droppedSpec.mediaPlayerEntityId)) {
			nextEntityIds.push(droppedSpec.mediaPlayerEntityId);
		}
	}

	const nextCellSpecs: Record<string, RoomCellSpec> = {};
	if (targetSection.cellSpecs) {
		Object.assign(nextCellSpecs, targetSection.cellSpecs);
	} else if (existingEntityIds.length > 0) {
		// A section saved before cells existed draws its entities from the room
		// key alone. Seed those cells first, or `resolveRoomCells` would return
		// only the dropped key and every existing tile would vanish.
		const seeded =
			toCellSpecRecord(
				resolveRoomCells(roomKey, existingEntityIds, allEntities),
			) ?? {};
		Object.assign(nextCellSpecs, seeded);
		for (const entityId of existingEntityIds) {
			if (
				Object.values(nextCellSpecs).some((spec) =>
					specReferencesEntity(spec, entityId),
				)
			) {
				continue;
			}
			nextCellSpecs[entityId] = { kind: "domain", entityId };
		}
	}
	if (!alreadyDrawn) {
		nextCellSpecs[droppedSpec.cellId ?? droppedSpec.entityId] = droppedSpec;
	}

	const nextRelatedEntityIds = [...(targetSection.relatedEntityIds ?? [])];
	for (const entityId of sourceCard.relatedEntityIds ?? []) {
		if (!nextRelatedEntityIds.includes(entityId)) {
			nextRelatedEntityIds.push(entityId);
		}
	}

	const nextLayouts = cleanResponsiveOverrides(
		state.layouts
			? Object.fromEntries(
					NARROW_BREAKPOINTS.flatMap((bp) => {
						const bpLayout = state.layouts?.[bp];
						return bpLayout
							? [[bp, bpLayout.filter((item) => item.i !== sourceCardId)]]
							: [];
					}),
				)
			: undefined,
	);

	return {
		cards: state.cards
			.filter((card) => card.id !== sourceCardId)
			.map((card) =>
				card.id === targetSectionId
					? {
							...card,
							entityIds: nextEntityIds,
							entityId: nextEntityIds[0] ?? card.entityId,
							cellSpecs: nextCellSpecs,
							...(nextRelatedEntityIds.length > 0
								? { relatedEntityIds: nextRelatedEntityIds }
								: {}),
						}
					: card,
			),
		layout: state.layout.filter((item) => item.i !== sourceCardId),
		...(nextLayouts ? { layouts: nextLayouts } : {}),
	};
}

/** The standalone card type a domain draws on the wall when nothing says better. */
const CARD_TYPE_BY_DOMAIN: Record<string, CardConfig["type"]> = {
	light: "light",
	switch: "switch",
	input_boolean: "switch",
	button: "button",
	input_button: "button",
	script: "trigger",
	automation: "trigger",
	scene: "scene",
	climate: "climate",
	fan: "fan",
	cover: "cover",
	sensor: "sensor",
	binary_sensor: "binary_sensor",
	number: "number",
	input_number: "number",
	select: "select",
	input_select: "select",
	lock: "lock",
	media_player: "media_player",
	timer: "timer",
	vacuum: "vacuum",
	camera: "camera",
	alarm_control_panel: "alarm",
	weather: "weather",
	calendar: "calendar",
	person: "person",
	water_heater: "water_heater",
};

/** The domain of an entity, mapped to the card that draws it standalone. */
export function cardTypeForDomain(entityId: string): CardConfig["type"] {
	return CARD_TYPE_BY_DOMAIN[entityId.split(".")[0] ?? ""] ?? "sensor";
}

/** Partner entity ids of a card, deduped and never repeating its own entity. */
function relatedIdsOf(
	primary: string,
	candidates: readonly (string | undefined)[],
): string[] {
	const seen = new Set<string>([primary]);
	const related: string[] = [];
	for (const candidate of candidates) {
		if (!candidate || seen.has(candidate)) continue;
		seen.add(candidate);
		related.push(candidate);
	}
	return related;
}

/**
 * The inverse of `moveCardIntoSection`: the standalone card a resolved section
 * cell becomes once it is taken out of its room. A shortcut is a section-only
 * placeholder, so it has no card of its own and reports `null`.
 */
export function cellSpecToCardConfig(
	entityId: string,
	spec?: RoomCellSpec,
	id?: string,
): CardConfig | null {
	if (spec?.kind === "shortcut") return null;

	const inferred = cardTypeForDomain(entityId);
	let type: CardConfig["type"] = inferred;
	let primary = entityId;
	let related: string[] = [];

	switch (spec?.kind) {
		case "nest_hub": {
			type = "nest_hub";
			// A display is drawn from whichever of its readings is its face.
			primary =
				spec.timersEntityId ?? spec.mediaPlayerEntityId ?? spec.entityId;
			related = relatedIdsOf(primary, [
				spec.entityId,
				spec.mediaPlayerEntityId,
				spec.timersEntityId,
				spec.alarmsEntityId,
				spec.alarmVolumeEntityId,
				spec.dndSwitchEntityId,
				spec.rebootButtonEntityId,
			]);
			break;
		}
		case "fridge": {
			type = "fridge";
			primary = spec.entityId;
			related = relatedIdsOf(primary, [
				spec.doorEntityId,
				spec.ecoSwitchEntityId,
				...(spec.secondaryEntityIds ?? []),
			]);
			break;
		}
		case "water_heater": {
			type = "water_heater";
			primary = spec.entityId;
			related = relatedIdsOf(primary, [
				spec.temperatureSensorId,
				spec.chargingBinaryId,
				spec.targetNumberId,
			]);
			break;
		}
		case "ev_charger": {
			type = "ev_charger";
			primary = spec.entityId;
			related = relatedIdsOf(primary, [
				spec.powerEntityId,
				spec.statusEntityId,
				spec.toggleEntityId,
				spec.currentLimitEntityId,
			]);
			break;
		}
		case "vehicle_cell": {
			type = "car";
			primary = spec.entityId;
			related = relatedIdsOf(primary, spec.secondaryEntityIds ?? []);
			break;
		}
		case "person": {
			type = "person";
			primary = spec.entityId;
			related = relatedIdsOf(primary, [
				spec.lastChangedEntityId,
				spec.trackerEntityId,
			]);
			break;
		}
		case "group_light": {
			type = "light";
			primary = spec.entityId;
			related = relatedIdsOf(primary, spec.entityIds ?? []);
			break;
		}
		default:
			// `domain`, `undefined` or a kind the registry grew since: the
			// entity's own domain is the card the wall would draw anyway.
			break;
	}

	const title = spec?.labelOverride?.trim() || undefined;
	return {
		id: id ?? baseCardId(primary),
		type,
		entityId: primary,
		...(related.length > 0 ? { relatedEntityIds: related } : {}),
		size: getCardRegistryEntry(type)?.defaultSize ?? "button",
		...(title ? { title } : {}),
		...(spec?.scheduleEntityId
			? { statusEntityId: spec.scheduleEntityId }
			: {}),
		...(spec?.tapTargetEntityId
			? { targetEntityId: spec.tapTargetEntityId }
			: {}),
	};
}

/**
 * Take one cell out of a section and put it back on the wall as a standalone
 * card. The section keeps its geometry whether or not anything is left in it: an
 * empty section is a place to drop a card back into, never a card deleted
 * behind the user's back.
 */
export function extractCardFromSection(
	state: DashboardState,
	sourceSectionId: string,
	cellKey: string,
	allEntities: Record<string, HassEntity> = {},
	dropPosition?: { x: number; y: number },
): DashboardState {
	const sourceSection = state.cards.find((card) => card.id === sourceSectionId);
	if (sourceSection?.type !== "area") return state;

	const specs = seedSectionCells(sourceSection, allEntities);
	const spec = specForCellKey(specs, sourceSection, cellKey);
	if (!spec) return state;

	const extracted = cellSpecToCardConfig(
		spec.entityId,
		spec,
		uniqueCardId(state, spec.entityId),
	);
	if (!extracted) return state;

	const nextCards = [
		...state.cards.map((card) =>
			card.id === sourceSectionId
				? sectionWithoutCell(card, specs, cellKey)
				: card,
		),
		extracted,
	];

	const placed = placeNewCard(state.layout, extracted);
	// A drop that names its grid cell lands there: the wall keeps the order the
	// user let go of, at the column the pointer was over.
	const target: LayoutItem = dropPosition
		? {
				...placed,
				x: Math.min(
					Math.max(0, Math.round(dropPosition.x)),
					Math.max(0, DASHBOARD_COLS.lg - placed.w),
				),
				y: Math.max(0, Math.round(dropPosition.y)),
			}
		: placed;
	const nextLayout = dropPosition
		? verticalCompactor.compact([...state.layout, target], DASHBOARD_COLS.lg)
		: [...state.layout, target];
	const nextLayouts = addToBreakpointOverrides(state.layouts, extracted);

	return {
		cards: nextCards,
		layout: normalizeLayout(nextLayout, nextCards, DASHBOARD_COLS.lg),
		...(nextLayouts ? { layouts: nextLayouts } : {}),
	};
}

/**
 * Move one cell from a section into another. The cell keeps its full composite
 * spec (its probes, its player, its label) and lands before the trailing
 * shortcuts of its new room; no card ever leaves the wall, so the layout and
 * every saved breakpoint are untouched.
 */
export function moveSectionCellToSection(
	state: DashboardState,
	sourceSectionId: string,
	cellKey: string,
	targetSectionId: string,
	allEntities: Record<string, HassEntity> = {},
): DashboardState {
	if (sourceSectionId === targetSectionId) return state;
	const sourceSection = state.cards.find((card) => card.id === sourceSectionId);
	const targetSection = state.cards.find((card) => card.id === targetSectionId);
	if (
		!sourceSection ||
		!targetSection ||
		sourceSection.type !== "area" ||
		targetSection.type !== "area"
	) {
		return state;
	}

	const sourceSpecs = seedSectionCells(sourceSection, allEntities);
	const spec = specForCellKey(sourceSpecs, sourceSection, cellKey);
	// A shortcut names a sheet of its own room: it is not a movable tile.
	if (!spec || spec.kind === "shortcut") return state;

	const targetSpecs = seedSectionCells(targetSection, allEntities);
	const targetEntityIds = sectionEntityIds(targetSection);
	const alreadyDrawn =
		targetEntityIds.includes(spec.entityId) ||
		Object.values(targetSpecs).some((entry) =>
			specOwnsPrimary(entry, spec.entityId),
		);

	const nextEntityIds = [...targetEntityIds];
	if (!targetEntityIds.includes(spec.entityId)) {
		let insertAt = nextEntityIds.length;
		while (
			insertAt > 0 &&
			isShortcutPlaceholder(nextEntityIds[insertAt - 1] as string, targetSpecs)
		) {
			insertAt -= 1;
		}
		nextEntityIds.splice(insertAt, 0, spec.entityId);
	}
	// The media room reads its players from the section's own entity ids.
	if (roomKeyForCard(targetSection) === "media" && spec.mediaPlayerEntityId) {
		if (!nextEntityIds.includes(spec.mediaPlayerEntityId)) {
			nextEntityIds.push(spec.mediaPlayerEntityId);
		}
	}

	const nextTargetSpecs: Record<string, RoomCellSpec> = { ...targetSpecs };
	if (!alreadyDrawn) nextTargetSpecs[cellKeyOf(spec)] = spec;

	const nextRelatedEntityIds = [...(targetSection.relatedEntityIds ?? [])];
	for (const entityId of partnerIdsOf(spec)) {
		if (entityId === spec.entityId) continue;
		if (!nextRelatedEntityIds.includes(entityId)) {
			nextRelatedEntityIds.push(entityId);
		}
	}

	return {
		...state,
		cards: state.cards.map((card) => {
			if (card.id === sourceSectionId) {
				return sectionWithoutCell(card, sourceSpecs, cellKey);
			}
			if (card.id !== targetSectionId) return card;
			const next: CardConfig = {
				...card,
				entityIds: nextEntityIds,
				entityId: nextEntityIds[0] ?? card.entityId,
				cellSpecs: nextTargetSpecs,
			};
			if (nextRelatedEntityIds.length > 0) {
				next.relatedEntityIds = nextRelatedEntityIds;
			}
			return next;
		}),
	};
}

/**
 * Move one cell to the place another holds, inside the same section. Room cells
 * resolve from `entityIds` first and from the saved specs after it, so both are
 * rebuilt in the new order: the wall, the room sheet and the media grid then
 * draw the same order, and it survives a reload.
 */
export function reorderSectionCells(
	state: DashboardState,
	sectionId: string,
	fromCellKey: string,
	toCellKey: string,
	allEntities: Record<string, HassEntity> = {},
): DashboardState {
	if (fromCellKey === toCellKey) return state;
	const section = state.cards.find((card) => card.id === sectionId);
	if (section?.type !== "area") return state;

	const entityIds = sectionEntityIds(section);
	const specs = seedSectionCells(section, allEntities);
	const orderedKeys = resolveRoomCells(
		roomKeyForCard(section),
		entityIds,
		{},
		specs,
	).map(cellKeyOf);
	const from = orderedKeys.indexOf(fromCellKey);
	const to = orderedKeys.indexOf(toCellKey);
	if (from < 0 || to < 0) return state;

	const nextKeys = [...orderedKeys];
	nextKeys.splice(from, 1);
	nextKeys.splice(to, 0, fromCellKey);

	// A cell whose key is one of the section's own ids is ordered by that list;
	// a shortcut lives only in the specs, so the record is rebuilt in both cases.
	const listed = new Set(entityIds);
	const placed = new Set<string>();
	const nextEntityIds: string[] = [];
	for (const key of nextKeys) {
		if (!listed.has(key) || placed.has(key)) continue;
		placed.add(key);
		nextEntityIds.push(key);
	}
	for (const entityId of entityIds) {
		if (placed.has(entityId)) continue;
		placed.add(entityId);
		nextEntityIds.push(entityId);
	}

	const nextSpecs: Record<string, RoomCellSpec> = {};
	for (const key of nextKeys) {
		const spec = specs[key];
		if (spec) nextSpecs[key] = spec;
	}
	for (const [key, spec] of Object.entries(specs)) {
		if (!(key in nextSpecs)) nextSpecs[key] = spec;
	}

	return {
		...state,
		cards: state.cards.map((card) =>
			card.id === sectionId
				? { ...card, entityIds: nextEntityIds, cellSpecs: nextSpecs }
				: card,
		),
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

		const cellSpecs = normalizeCellSpecs(entry.cellSpecs);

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
			// `false` is a real choice: only a boolean is kept, and an omitted
			// flag stays omitted so it keeps reading as "shown".
			...(typeof entry.showTitle === "boolean"
				? { showTitle: entry.showTitle }
				: {}),
			...(typeof entry.showSubtitle === "boolean"
				? { showSubtitle: entry.showSubtitle }
				: {}),
			...(typeof entry.showStatus === "boolean"
				? { showStatus: entry.showStatus }
				: {}),
			...(stringList(entry.entityIds)
				? { entityIds: stringList(entry.entityIds) }
				: {}),
			...(stringList(entry.relatedEntityIds)
				? { relatedEntityIds: stringList(entry.relatedEntityIds) }
				: {}),
			...(typeof entry.roomKey === "string" && entry.roomKey !== ""
				? { roomKey: entry.roomKey }
				: {}),
			...(cellSpecs ? { cellSpecs } : {}),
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
	const nextLayouts = addToBreakpointOverrides(state.layouts, config);
	return {
		cards: [...state.cards, config],
		layout: [...state.layout, placeNewCard(state.layout, config)],
		...(nextLayouts ? { layouts: nextLayouts } : {}),
	};
}

export type SectionCardPatch = Partial<
	Pick<
		CardConfig,
		| "title"
		| "subtitle"
		| "showTitle"
		| "showSubtitle"
		| "showStatus"
		| "entityIds"
		| "cellSpecs"
		| "relatedEntityIds"
	>
> & {
	statusEntityId?: string;
	targetEntityId?: string;
	/** The face of the section, rewritten with `entityIds` when both arrive. */
	entityId?: string;
};

/**
 * Rewrite the header and the entity wiring of one section. A cleared subtitle
 * or entity link is dropped from the card instead of stored as an empty string,
 * and `layout` / `layouts` are carried over untouched: renaming a section never
 * moves it.
 */
export function updateCardInDashboard(
	state: DashboardState,
	cardId: string,
	patch: SectionCardPatch,
): DashboardState {
	if (!state.cards.some((card) => card.id === cardId)) return state;
	return {
		...state,
		cards: state.cards.map((card) => {
			if (card.id !== cardId) return card;
			const next: CardConfig = { ...card };
			if (patch.title !== undefined) next.title = patch.title;
			if ("subtitle" in patch) {
				if (patch.subtitle) next.subtitle = patch.subtitle;
				else delete next.subtitle;
			}
			if (patch.showTitle !== undefined) next.showTitle = patch.showTitle;
			if (patch.showSubtitle !== undefined)
				next.showSubtitle = patch.showSubtitle;
			if (patch.showStatus !== undefined) next.showStatus = patch.showStatus;
			if ("statusEntityId" in patch) {
				if (patch.statusEntityId) next.statusEntityId = patch.statusEntityId;
				else delete next.statusEntityId;
			}
			if ("targetEntityId" in patch) {
				if (patch.targetEntityId) next.targetEntityId = patch.targetEntityId;
				else delete next.targetEntityId;
			}
			// A section's entities and its cells move together: a spec left
			// behind would draw a card for an entity the section no longer holds.
			if (patch.entityIds !== undefined) {
				next.entityIds = [...patch.entityIds];
				next.entityId = patch.entityId ?? patch.entityIds[0] ?? "";
			}
			if ("cellSpecs" in patch) {
				if (patch.cellSpecs) next.cellSpecs = patch.cellSpecs;
				else delete next.cellSpecs;
			}
			if ("relatedEntityIds" in patch) {
				if (patch.relatedEntityIds && patch.relatedEntityIds.length > 0) {
					next.relatedEntityIds = [...patch.relatedEntityIds];
				} else {
					delete next.relatedEntityIds;
				}
			}
			return next;
		}),
	};
}

/**
 * The same three header flags on every room section at once, so a wall of
 * headless sections is one tap instead of eight dialogs.
 */
export function applySectionVisibilityToAll(
	state: DashboardState,
	visibility: Pick<CardConfig, "showTitle" | "showSubtitle" | "showStatus">,
): DashboardState {
	const flags = ["showTitle", "showSubtitle", "showStatus"] as const;
	return {
		...state,
		cards: state.cards.map((card) => {
			if (card.type !== "area") return card;
			const next: CardConfig = { ...card };
			for (const flag of flags) {
				const value = visibility[flag];
				if (typeof value === "boolean") next[flag] = value;
			}
			return next;
		}),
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
