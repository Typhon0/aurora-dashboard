import type { HassEntity } from "home-assistant-js-websocket";
import {
	CARD_REGISTRY,
	type CardConfig,
	type CardSize,
	type CardType,
} from "./cardRegistry";

const SIZE_BY_TYPE = new Map<CardType, CardSize>(
	CARD_REGISTRY.map((entry) => [entry.type, entry.defaultSize]),
);

const DEFAULT_MAX_CARDS = 28;

/** Per-type caps, so one noisy domain cannot fill the grid. */
const CAPS = {
	weather: 1,
	alarm: 1,
	family: 1,
	camera: 2,
	climate: 2,
	light: 5,
	lock: 2,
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

/**
 * Auto-generated names carry no meaning on a dashboard: bare UUIDs from
 * integrations that never set a name, and the Zigbee scene/switch entities
 * (`"Lumière buffet" Switch 1:OFF`).
 */
const JUNK_NAMES = [
	/^[0-9a-f]{8}[-_][0-9a-f]{4,}$/i,
	/\b(?:scene|switch)\s+\d+(?::(?:on|off))?$/i,
];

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

const usableName = (entity: HassEntity): boolean => {
	const name = friendlyName(entity);
	if (!name || name === entity.entity_id) return false;
	return !JUNK_NAMES.some((pattern) => pattern.test(name));
};

/**
 * A vehicle is the only device that exposes a lock, a cover and a climate
 * entity under one slug. Detecting it by that signature keeps the car's parts
 * together instead of sprinkling six unrelated tiles through the grid.
 */
function vehicleStems(all: HassEntity[]): string[] {
	const stems: string[] = [];
	for (const lock of all) {
		if (entityDomain(lock) !== "lock") continue;
		const slug = entitySlug(lock);
		if (!slug.endsWith("_lock")) continue;
		const stem = slug.slice(0, -"_lock".length);
		if (!stem) continue;
		const shares = (domain: string) =>
			all.some(
				(entity) =>
					entityDomain(entity) === domain && entitySlug(entity).includes(stem),
			);
		if (shares("cover") && shares("climate")) stems.push(stem);
	}
	return stems;
}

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
 * Turns the live entity store into a first dashboard: the appliances that make
 * up the house, then the sensors that carry information. Deterministic for a
 * given entity set, capped so a house with 800 sensors still gets one screen.
 */
export function buildDashboardFromEntities(
	entities: Record<string, HassEntity>,
	maxCards = DEFAULT_MAX_CARDS,
): CardConfig[] {
	const all = Object.values(entities).sort((a, b) =>
		a.entity_id.localeCompare(b.entity_id),
	);
	const stems = vehicleStems(all);
	const vehicleIds = new Set(
		all
			.filter((entity) =>
				stems.some((stem) => entitySlug(entity).includes(stem)),
			)
			.map((entity) => entity.entity_id),
	);

	const byDomain = (domain: string) =>
		all.filter(
			(entity) =>
				entityDomain(entity) === domain &&
				!vehicleIds.has(entity.entity_id) &&
				usableName(entity) &&
				!(domain === "climate" && APPLIANCE_CLIMATE.test(entity.entity_id)),
		);

	const cards: CardConfig[] = [];
	const used = new Set<string>();

	const push = (card: CardConfig) => {
		if (cards.length >= maxCards || used.has(card.id)) return;
		used.add(card.id);
		cards.push(card);
	};

	const take = (domain: string, type: CardType, cap: number) => {
		for (const entity of byDomain(domain).slice(0, cap)) {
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

	const people = byDomain("person");
	if (people.length > 0) {
		push(
			makeCard(people[0], "family", {
				title: "Family",
				entityIds: people.map((person) => person.entity_id),
			}),
		);
	}

	const [vehicleStem] = stems;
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
	take("climate", "climate", CAPS.climate);
	take("light", "light", CAPS.light);
	take("lock", "lock", CAPS.lock);
	take("cover", "cover", CAPS.cover);
	take("calendar", "calendar", CAPS.calendar);

	for (const [wantedClass, cap] of SENSOR_CLASSES) {
		let taken = 0;
		for (const entity of byDomain("sensor")) {
			if (taken >= cap) break;
			if (deviceClass(entity) !== wantedClass || !numeric(entity)) continue;
			if (used.has(`sensor-${entity.entity_id.replace(".", "-")}`)) continue;
			push(makeCard(entity, "sensor"));
			taken += 1;
		}
	}

	let binaryTaken = 0;
	for (const wantedClass of BINARY_CLASSES) {
		for (const entity of byDomain("binary_sensor")) {
			if (binaryTaken >= CAPS.binary_sensor) break;
			if (deviceClass(entity) !== wantedClass) continue;
			const before = cards.length;
			push(makeCard(entity, "binary_sensor"));
			if (cards.length > before) binaryTaken += 1;
		}
	}

	take("media_player", "media_player", CAPS.media_player);

	// Switches are numerous and often diagnostic; keep the named plugs/pumps.
	const switchPattern = /prise|plug|socket|pump|pompe|ventil|radiator|charge/i;
	for (const entity of byDomain("switch")) {
		if (cards.filter((card) => card.type === "switch").length >= CAPS.switch) {
			break;
		}
		if (switchPattern.test(entity.entity_id)) {
			push(makeCard(entity, "switch"));
		}
	}

	take("scene", "scene", CAPS.scene);

	return cards.slice(0, maxCards);
}
