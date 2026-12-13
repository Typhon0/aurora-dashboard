import type { HassEntity } from "home-assistant-js-websocket";
import { vehicleEntityIds } from "./vehicle";

export interface Room {
	key: string;
	name: string;
	subtitle: string;
	entityIds: string[];
}

/**
 * Auto-generated names carry no meaning on a dashboard: bare UUIDs from
 * integrations that never set a name, and the Zigbee scene/switch entities
 * (`"Lumière buffet" Switch 1:OFF`).
 */
const JUNK_NAMES = [
	/^[0-9a-f]{8}[-_][0-9a-f]{4,}$/i,
	/\b(?:scene|switch)\s+\d+(?::(?:on|off))?$/i,
	/\bdo not disturb\b/i,
];

const APPLIANCE_CLIMATE = /refrigerat|fridge|freezer|congel/i;

/** Binary sensor classes worth a tile. */
const TILE_BINARY_CLASSES = new Set([
	"door",
	"window",
	"motion",
	"smoke",
	"garage_door",
	"occupancy",
	"moisture",
]);

/** Sensor classes worth a tile. */
const TILE_SENSOR_CLASSES = new Set([
	"temperature",
	"humidity",
	"power",
	"energy",
	"co2",
	"pm25",
]);

/** Domains a room tile may show, best first. */
const TILE_DOMAINS = [
	"person",
	"light",
	"switch",
	"climate",
	"media_player",
	"cover",
	"fan",
	"vacuum",
	"water_heater",
	"lock",
	"scene",
	"binary_sensor",
	"sensor",
	"timer",
	"number",
	"select",
	"script",
];

/** Matched against the slug and the friendly name, in this order. */
const ROOMS: { key: string; match: RegExp; name: string; subtitle: string }[] =
	[
		{
			key: "salon",
			match: /salon|living|buffet/,
			name: "Salon",
			subtitle: "Ambiance & chauffage",
		},
		{
			key: "bureau",
			match: /bureau|office/,
			name: "Bureau",
			subtitle: "Espace de travail",
		},
		{
			key: "cuisine",
			match: /cuisine|kitchen|refrigerat|fridge|freezer/,
			name: "Cuisine",
			subtitle: "Confort & équipements",
		},
		{
			key: "chambre",
			match: /chambre|bedroom|chevet|nightstand|bedside/,
			name: "Chambre",
			subtitle: "Nuit & confort",
		},
		{
			key: "buanderie",
			match: /buanderie|laundry/,
			name: "Buanderie",
			subtitle: "Chaufferie & entretien",
		},
		{
			key: "media",
			match: /sejour|séjour|media|salle/,
			name: "Média",
			subtitle: "Ambiance & audio",
		},
		{
			key: "energie",
			match: /tesla|wallbox|energie|énergie|batterie|charge/,
			name: "Énergie",
			subtitle: "Mobilité & recharge",
		},
		{
			key: "maison",
			match: /maison|person|presence|présence|famille/,
			name: "Maison",
			subtitle: "Présences & famille",
		},
	];

export const MAX_ROOM_TILES = 8;

/** A section below this many primary tiles borrows diagnostic ones. */
const MIN_ROOM_TILES = 4;

/** Configuration entities: useful as a fallback, noise in a full section. */
const FILLER_DOMAINS = new Set(["number", "select"]);

const entityDomain = (entity: HassEntity) =>
	entity.entity_id.split(".")[0] ?? "";

const entitySlug = (entity: HassEntity) => entity.entity_id.split(".")[1] ?? "";

const friendlyName = (entity: HassEntity): string | undefined => {
	const name = entity.attributes.friendly_name;
	return typeof name === "string" && name.trim() ? name.trim() : undefined;
};

const deviceClass = (entity: HassEntity): string => {
	const value = entity.attributes.device_class;
	return typeof value === "string" ? value : "";
};

export function isMeaningfulName(entity: HassEntity): boolean {
	const name = friendlyName(entity);
	if (!name || name === entity.entity_id) return false;
	return !JUNK_NAMES.some((pattern) => pattern.test(name));
}

/** Whether the entity describes a room well enough to earn a tile. */
export function isRoomTile(entity: HassEntity): boolean {
	if (!isMeaningfulName(entity)) return false;
	const domain = entityDomain(entity);
	if (!TILE_DOMAINS.includes(domain)) return false;
	if (
		domain === "binary_sensor" &&
		!TILE_BINARY_CLASSES.has(deviceClass(entity))
	) {
		return false;
	}
	if (domain === "climate" && APPLIANCE_CLIMATE.test(entity.entity_id)) {
		return false;
	}
	return true;
}

function roomFor(entity: HassEntity): string | null {
	// People carry no room in their slug; they belong to the household section.
	if (entityDomain(entity) === "person") return "maison";
	const haystack = `${entitySlug(entity)} ${friendlyName(entity) ?? ""}`
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");
	const room = ROOMS.find((candidate) => candidate.match.test(haystack));
	return room ? room.key : null;
}

/**
 * Groups the entity store into the rooms of a home, so the kiosk can show one
 * section per room instead of one flat wall of tiles. Deterministic: rooms come
 * in a fixed order and tiles are sorted by domain rank then entity id.
 */
export function groupByRoom(
	entities: Record<string, HassEntity>,
	maxTiles = MAX_ROOM_TILES,
): Room[] {
	const buckets = new Map<string, HassEntity[]>();
	const vehicle = vehicleEntityIds(Object.values(entities));

	for (const entity of Object.values(entities)) {
		if (vehicle.has(entity.entity_id)) continue;
		if (!isRoomTile(entity)) continue;
		const key = roomFor(entity);
		if (!key) continue;
		const list = buckets.get(key) ?? [];
		list.push(entity);
		buckets.set(key, list);
	}

	const rooms: Room[] = [];
	for (const definition of ROOMS) {
		const bucket = buckets.get(definition.key);
		if (!bucket || bucket.length === 0) continue;
		// Round-robin across domains so a room with seven lights still shows its
		// boiler. Configuration entities (select/number, classless sensors) only
		// fill a section that would otherwise be sparse.
		const domainRank = (entity: HassEntity) =>
			TILE_DOMAINS.indexOf(entityDomain(entity));
		const isFiller = (entity: HassEntity) => {
			const domain = entityDomain(entity);
			if (FILLER_DOMAINS.has(domain)) return true;
			return (
				domain === "sensor" && !TILE_SENSOR_CLASSES.has(deviceClass(entity))
			);
		};
		const order = (a: HassEntity, b: HassEntity) => {
			const rank = domainRank(a) - domainRank(b);
			return rank !== 0 ? rank : a.entity_id.localeCompare(b.entity_id);
		};

		const primaryGroups = new Map<string, HassEntity[]>();
		for (const entity of bucket.filter((item) => !isFiller(item)).sort(order)) {
			const list = primaryGroups.get(entityDomain(entity)) ?? [];
			list.push(entity);
			primaryGroups.set(entityDomain(entity), list);
		}
		const filler = bucket.filter(isFiller).sort(order);

		const picked: HassEntity[] = [];
		for (let round = 0; picked.length < maxTiles; round += 1) {
			let added = false;
			for (const domain of TILE_DOMAINS) {
				const entity = primaryGroups.get(domain)?.[round];
				if (!entity) continue;
				picked.push(entity);
				added = true;
				if (picked.length >= maxTiles) break;
			}
			if (!added) break;
		}
		for (const entity of filler) {
			if (picked.length >= MIN_ROOM_TILES) break;
			picked.push(entity);
		}

		const ranked = picked.map((entity) => entity.entity_id);

		rooms.push({
			key: definition.key,
			name: definition.name,
			subtitle: definition.subtitle,
			entityIds: ranked,
		});
	}

	return rooms;
}

const SIDEBAR_ROOM_KEYS: Record<string, string> = {
	"Living Room": "salon",
	Kitchen: "cuisine",
	Bedroom: "chambre",
	Office: "bureau",
};

/**
 * Matches a dashboard card's text (title / entity IDs) against a sidebar room tab
 * using the bilingual room matchers defined in ROOMS.
 */
export function matchesSidebarRoom(
	sidebarRoomId: string,
	candidateText: string,
): boolean {
	if (sidebarRoomId === "Home") return true;
	const lower = candidateText.toLowerCase();
	const mappedKey = SIDEBAR_ROOM_KEYS[sidebarRoomId];
	if (mappedKey) {
		const def = ROOMS.find((room) => room.key === mappedKey);
		if (def?.match.test(lower)) return true;
	}
	return lower.includes(sidebarRoomId.toLowerCase());
}
