import type { HassEntity } from "home-assistant-js-websocket";
import {
	CARD_REGISTRY,
	type CardConfig,
	type CardSize,
	type CardType,
	type RoomCellSpec,
} from "./cardRegistry";
import {
	resolveRoomCells,
	toCellSpecRecord,
	vehicleRoomCells,
} from "./roomCellSpecs";
import {
	groupByRoom,
	heatingLinkFor,
	isMeaningfulName,
	type Room,
} from "./rooms";
import { findVehicleStems, vehicleEntityIds } from "./vehicle";

const SIZE_BY_TYPE = new Map<CardType, CardSize>(
	CARD_REGISTRY.map((entry) => [entry.type, entry.defaultSize]),
);

const DEFAULT_MAX_CARDS = 28;

/** Eight 2×3 blocks fill the 8-column wall grid as 4 across, 2 down. */
const WALL_ROOMS = 8;

/** Per-type caps, so one noisy domain cannot fill the grid. */
const CAPS = {
	weather: 1,
	alarm: 1,
	lock: 1,
	camera: 2,
	climate: 2,
	light: 5,
	cover: 2,
	calendar: 1,
	media_player: 2,
	switch: 2,
	scene: 2,
	binary_sensor: 3,
} as const;

/** Numeric sensor device classes worth a tile, in priority order. */
const SENSOR_CLASSES = [
	["temperature", 2],
	["humidity", 2],
	["power", 1],
	["energy", 1],
	["co2", 1],
	["pm25", 1],
] as const;

const BINARY_CLASSES = ["door", "smoke", "motion", "window", "garage_door"];

/** Appliance climate zones (fridge, freezer) are not room thermostats. */
const APPLIANCE_CLIMATE = /refrigerat|fridge|freezer|congel/i;

const VEHICLE_DOMAINS = new Set([
	"sensor",
	"binary_sensor",
	"switch",
	"climate",
	"lock",
	"cover",
	"device_tracker",
]);

const entityDomain = (entity: HassEntity) =>
	entity.entity_id.split(".")[0] ?? "";

const entitySlug = (entity: HassEntity) => entity.entity_id.split(".")[1] ?? "";

const normalize = (value: string) => value.toLowerCase();

const friendlyName = (entity: HassEntity): string | undefined => {
	const name = entity.attributes.friendly_name;
	return typeof name === "string" && name.trim() ? name.trim() : undefined;
};

const numeric = (entity: HassEntity): boolean => {
	const value = Number(entity.state);
	return entity.state !== "" && Number.isFinite(value);
};

const deviceClass = (entity: HassEntity): string => {
	const value = entity.attributes.device_class;
	return typeof value === "string" ? value : "";
};

function makeCard(
	entity: HassEntity,
	type: CardType,
	extra: Partial<CardConfig> = {},
): CardConfig {
	const title = friendlyName(entity);
	return {
		id: `${type}-${entity.entity_id.replace(".", "-")}`,
		type,
		entityId: entity.entity_id,
		size: SIZE_BY_TYPE.get(type) ?? "widget",
		...(title ? { title } : {}),
		...extra,
	};
}

/**
 * The roles the `Média` section reads from the entity store rather than from a
 * room bucket: the conditional selector, the media server's now-playing sensor
 * and the artwork sensor. Matched by slug shape, never by a fixed entity id.
 */
function mediaAuxiliaries(
	entities: Record<string, HassEntity>,
): string[] | undefined {
	const all = Object.values(entities);
	const find = (domain: string, pattern: RegExp) =>
		all.find(
			(entity) =>
				entityDomain(entity) === domain &&
				pattern.test(normalize(entitySlug(entity))),
		)?.entity_id;
	const ids = [
		find("select", /conditional|media_source|source/),
		find("sensor", /jellyfin|now_playing|playing/),
		find("sensor", /artwork|poster|jaquette|media_image/),
	].filter((id): id is string => Boolean(id));
	return ids.length > 0 ? ids : undefined;
}

/**
 * A room is always a 2×3 block: four real cards need the 465×550 tall shape,
 * and the rest of the room's entities overflow into the room sheet. Its cells
 * are resolved here, where the whole entity store is available, so a probe is
 * paired with the boiler it belongs to.
 */
const roomCard = (
	room: Room,
	entities: Record<string, HassEntity>,
	vehicleSpecs: RoomCellSpec[] = [],
): CardConfig => {
	const cellSpecs = toCellSpecRecord([
		...resolveRoomCells(room.key, room.entityIds, entities),
		...vehicleSpecs,
	]);
	const related = room.key === "media" ? mediaAuxiliaries(entities) : undefined;
	return {
		id: `area-${room.key}`,
		type: "area",
		entityId: room.entityIds[0] ?? "",
		entityIds: room.entityIds,
		title: room.name,
		subtitle: room.subtitle,
		size: "tall",
		roomKey: room.key,
		...(cellSpecs ? { cellSpecs } : {}),
		...(related ? { relatedEntityIds: related } : {}),
		...heatingLinkFor(entities, room.key),
	};
};

/**
 * Turns the live entity store into a first dashboard. A home with recognisable
 * rooms gets one section per room, the way a wall tablet is usually laid out;
 * anything else falls back to one card per appliance plus headline sensors.
 * Deterministic for a given entity set, capped so 800 sensors still fit one
 * screen.
 */
export function buildDashboardFromEntities(
	entities: Record<string, HassEntity>,
	maxCards = DEFAULT_MAX_CARDS,
): CardConfig[] {
	const all = Object.values(entities).sort((a, b) =>
		a.entity_id.localeCompare(b.entity_id),
	);
	const stems = findVehicleStems(all);
	const vehicleIds = vehicleEntityIds(all);

	const byDomain = (domain: string) =>
		all.filter(
			(entity) =>
				entityDomain(entity) === domain &&
				!vehicleIds.has(entity.entity_id) &&
				isMeaningfulName(entity) &&
				!(domain === "climate" && APPLIANCE_CLIMATE.test(entity.entity_id)),
		);

	const cards: CardConfig[] = [];
	const used = new Set<string>();
	/** Entities already drawn by a card, so the fallback never repeats one. */
	const shown = new Set<string>();

	const push = (card: CardConfig) => {
		if (cards.length >= maxCards || used.has(card.id)) return;
		used.add(card.id);
		shown.add(card.entityId);
		for (const id of card.entityIds ?? []) shown.add(id);
		cards.push(card);
	};

	const take = (domain: string, type: CardType, cap: number) => {
		for (const entity of byDomain(domain).slice(0, cap)) {
			if (shown.has(entity.entity_id)) continue;
			push(makeCard(entity, type));
		}
	};

	push({
		id: "time-clock",
		type: "time",
		entityId: "time",
		size: SIZE_BY_TYPE.get("time") ?? "feature",
	});

	take("weather", "weather", CAPS.weather);
	take("alarm_control_panel", "alarm", CAPS.alarm);
	take("lock", "lock", CAPS.lock);

	const rooms = groupByRoom(entities);
	// A car whose entities name a room already sits in that room; only the
	// others still need a standalone card, or the wall would show two.
	const vehicleCells = vehicleRoomCells(entities);
	const specsFor = (roomKey: string) =>
		vehicleCells
			.filter((cell) => cell.roomKey === roomKey)
			.map((cell) => cell.spec);
	for (const room of rooms) {
		push(roomCard(room, entities, specsFor(room.key)));
	}

	const roomedStems = new Set(
		vehicleCells
			.filter((cell) => rooms.some((room) => room.key === cell.roomKey))
			.map((cell) => cell.stem),
	);
	const vehicleStem = stems.find((stem) => !roomedStems.has(stem));
	if (vehicleStem) {
		const vehicle = all.filter((entity) =>
			entitySlug(entity).includes(vehicleStem),
		);
		const primary =
			vehicle.find(
				(entity) => entity.entity_id === `lock.${vehicleStem}_lock`,
			) ?? vehicle.find((entity) => entityDomain(entity) === "lock");
		if (primary) {
			const related = vehicle
				.filter(
					(entity) =>
						entity.entity_id !== primary.entity_id &&
						VEHICLE_DOMAINS.has(entityDomain(entity)),
				)
				.map((entity) => entity.entity_id)
				.slice(0, 40);
			push(
				makeCard(primary, "car", {
					title: friendlyName(primary)?.replace(/\s+Lock$/i, ""),
					...(related.length > 0 ? { relatedEntityIds: related } : {}),
				}),
			);
		}
	}

	take("camera", "camera", CAPS.camera);

	// A house without room names in its entities still deserves a dashboard.
	if (rooms.length < 2) {
		take("climate", "climate", CAPS.climate);
		take("light", "light", CAPS.light);
		take("cover", "cover", CAPS.cover);
		take("calendar", "calendar", CAPS.calendar);

		for (const [wantedClass, cap] of SENSOR_CLASSES) {
			let taken = 0;
			for (const entity of byDomain("sensor")) {
				if (taken >= cap) break;
				if (deviceClass(entity) !== wantedClass || !numeric(entity)) continue;
				if (shown.has(entity.entity_id)) continue;
				push(makeCard(entity, "sensor"));
				taken += 1;
			}
		}

		let binaryTaken = 0;
		for (const wantedClass of BINARY_CLASSES) {
			for (const entity of byDomain("binary_sensor")) {
				if (binaryTaken >= CAPS.binary_sensor) break;
				if (deviceClass(entity) !== wantedClass) continue;
				if (shown.has(entity.entity_id)) continue;
				const before = cards.length;
				push(makeCard(entity, "binary_sensor"));
				if (cards.length > before) binaryTaken += 1;
			}
		}

		take("media_player", "media_player", CAPS.media_player);

		// Switches are numerous and often diagnostic; keep the named plugs/pumps.
		const switchPattern =
			/prise|plug|socket|pump|pompe|ventil|radiator|charge/i;
		for (const entity of byDomain("switch")) {
			if (
				cards.filter((card) => card.type === "switch").length >= CAPS.switch
			) {
				break;
			}
			if (shown.has(entity.entity_id)) continue;
			if (switchPattern.test(entity.entity_id)) {
				push(makeCard(entity, "switch"));
			}
		}

		take("scene", "scene", CAPS.scene);
	}

	return cards.slice(0, maxCards);
}

/**
 * The wall-mounted preset: nothing but room cards, each one 2×3, so eight rooms
 * tile a 1920×1080 screen as 4 across over two rows. A room's extra entities
 * stay reachable behind its header, in the room sheet.
 */
export function buildRoomWallDashboard(
	entities: Record<string, HassEntity>,
	maxCards = WALL_ROOMS,
): CardConfig[] {
	const vehicleCells = vehicleRoomCells(entities);
	return groupByRoom(entities)
		.slice(0, maxCards)
		.map((room) =>
			roomCard(
				room,
				entities,
				vehicleCells
					.filter((cell) => cell.roomKey === room.key)
					.map((cell) => cell.spec),
			),
		);
}

/**
 * What a kiosk with no saved layout opens on: the 4×2 room wall, or the
 * domain-based dashboard for a home whose entity names carry no room at all, so
 * the wall never comes up empty.
 */
export function buildFirstRunDashboard(
	entities: Record<string, HassEntity>,
): CardConfig[] {
	const wall = buildRoomWallDashboard(entities);
	return wall.length > 0 ? wall : buildDashboardFromEntities(entities);
}

/** The room-owned fields of a section, as the builder derives them today. */
export type RoomSectionFields = Pick<
	CardConfig,
	| "entityId"
	| "entityIds"
	| "cellSpecs"
	| "relatedEntityIds"
	| "statusEntityId"
	| "targetEntityId"
>;

/**
 * Re-reads one room section from the live store, the way a first run would
 * build it: an entity Home Assistant gained since the section was saved (a new
 * display, a boiler probe) is resolved into its composite cell instead of
 * waiting for a hand-written spec. Returns `null` when the room has no entity
 * left, so the caller never wipes a section with an empty rebuild.
 */
export function rebuildRoomSectionFromEntities(
	roomKey: string,
	entities: Record<string, HassEntity>,
): RoomSectionFields | null {
	const room = groupByRoom(entities).find(
		(candidate) => candidate.key === roomKey,
	);
	if (!room) return null;

	const vehicleSpecs = vehicleRoomCells(entities)
		.filter((cell) => cell.roomKey === roomKey)
		.map((cell) => cell.spec);
	const rebuilt = roomCard(room, entities, vehicleSpecs);

	return {
		entityId: rebuilt.entityId,
		entityIds: rebuilt.entityIds,
		...(rebuilt.cellSpecs ? { cellSpecs: rebuilt.cellSpecs } : {}),
		...(rebuilt.relatedEntityIds
			? { relatedEntityIds: rebuilt.relatedEntityIds }
			: {}),
		...(rebuilt.statusEntityId
			? { statusEntityId: rebuilt.statusEntityId }
			: {}),
		...(rebuilt.targetEntityId
			? { targetEntityId: rebuilt.targetEntityId }
			: {}),
	};
}
