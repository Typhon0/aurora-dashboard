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
	// Configuration knobs exposed as entities (Zigbee/Media/EVSE), never wall
	// content: they are set once and then live in an integration menu.
	/\bpower[-_ ]on[\s_-]+behaviou?r\b/i,
	/conditional[\s_-]*media/i,
	/\beco[\s_-]+friendly\b/i,
	/\bice[\s_-]+plus\b/i,
	/\bkiosk[\s_-]*tablet\b/i,
	// Automation helpers and diagnostic read-outs of a hub or a speaker: a
	// wall panel has no use for a pause timer, an alarm volume or a bare
	// cast-device status tile.
	/\bpause[\s_-]+a[eé]ration\b/i,
	/\balarm[\s_-]+vol(?:ume)?\b/i,
	/^ve[\s_-]+co[uû]t\b/i,
	/\bdevice$/i,
];

const APPLIANCE_CLIMATE = /refrigerat|fridge|freezer|congel/i;

const entityDomain = (entity: HassEntity) =>
	entity.entity_id.split(".")[0] ?? "";

const entitySlug = (entity: HassEntity) => entity.entity_id.split(".")[1] ?? "";

/**
 * Google Home leaves its `_timers` / `_alarms` readings `unavailable` while
 * nothing is scheduled, and publishes the hub's own status next to the state.
 * An idle hub is live: it must not be read as a dead placeholder.
 */
export function isLiveHubSensor(entity: HassEntity): boolean {
	if (entityDomain(entity) !== "sensor") return false;
	const attributes = entity.attributes as Record<string, unknown>;
	return (
		typeof attributes.next_timer_status === "string" ||
		typeof attributes.next_alarm_status === "string"
	);
}

/** A smart display reading: its timers, its alarms, or any sensor of one. */
const isHubReading = (entity: HassEntity): boolean =>
	isLiveHubSensor(entity) ||
	(entityDomain(entity) === "sensor" &&
		/_(?:timers|alarms)$/.test(entitySlug(entity)));

/** States that mean "the integration has no reading", not "the room is off". */
const isUnusableState = (entity: HassEntity) =>
	isLiveHubSensor(entity)
		? false
		: entity.state === "unavailable" ||
			entity.state === "unknown" ||
			entity.state === "" ||
			/^(?:none|n\/a|nan)$/i.test(entity.state.trim());

/** Domains that only report; the per-device cap applies to these. */
const READ_ONLY_DOMAINS = new Set(["sensor", "binary_sensor"]);

/**
 * Two readings from one appliance are enough for a room cell: the fridge door
 * and its probe, not four variations of the same fridge.
 */
const MAX_READINGS_PER_DEVICE = 2;

const deviceKey = (entity: HassEntity) =>
	entitySlug(entity).split("_")[0] ?? entity.entity_id;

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

const friendlyName = (entity: HassEntity): string | undefined => {
	const name = entity.attributes.friendly_name;
	return typeof name === "string" && name.trim() ? name.trim() : undefined;
};

const deviceClass = (entity: HassEntity): string => {
	const value = entity.attributes.device_class;
	return typeof value === "string" ? value : "";
};

/** The freezer side of a fridge is its second reading, never its face. */
const APPLIANCE_FREEZER = /freezer|congel/i;

const compartmentRank = (entity: HassEntity): number =>
	APPLIANCE_FREEZER.test(entitySlug(entity).toLowerCase()) ? 1 : 0;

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

/** A PC's session sensor names the office it runs in, not the machine. */
const SESSION_SENSOR = /(?:^|_)(?:loggeduser|logged_user)(?:_|$)/;

/**
 * A player belongs to the media section of the house, not to the room whose
 * name it repeats: `media_player.cuisine` is the kitchen speaker of `Média`.
 */
const MEDIA_DOMAIN = "media_player";

const normalizeText = (value: string): string =>
	value
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");

/**
 * The room a free-form label names — a Home Assistant area's `name` or
 * `area_id` — or `null` when it names none. An area is the only room source a
 * registry-backed picker has, so it resolves through the same dictionary the
 * entity store uses.
 */
export function roomKeyForLabel(label: string): string | null {
	const haystack = normalizeText(label ?? "").trim();
	if (!haystack) return null;
	const room = ROOMS.find((candidate) => candidate.match.test(haystack));
	return room ? room.key : null;
}

/** The display name of a room key, for a section the user adds by hand. */
export function roomNameForKey(key: string): string | undefined {
	return ROOMS.find((candidate) => candidate.key === key)?.name;
}

/** The room an entity belongs to, or `null` when its name names none. */
export function roomKeyForEntity(entity: HassEntity): string | null {
	// People carry no room in their slug; they belong to the household section.
	if (entityDomain(entity) === "person") return "maison";
	if (entityDomain(entity) === MEDIA_DOMAIN) return "media";
	if (
		entityDomain(entity) === "sensor" &&
		SESSION_SENSOR.test(entitySlug(entity).toLowerCase())
	) {
		return "bureau";
	}
	const haystack = normalizeText(
		`${entitySlug(entity)} ${friendlyName(entity) ?? ""}`,
	);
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
		const key = roomKeyForEntity(entity);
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
			// A hub's timers and alarms belong next to the appliances of the
			// room, not to the diagnostics a sparse section borrows.
			if (isHubReading(entity)) return false;
			const domain = entityDomain(entity);
			if (FILLER_DOMAINS.has(domain)) return true;
			return (
				domain === "sensor" && !TILE_SENSOR_CLASSES.has(deviceClass(entity))
			);
		};
		const order = (a: HassEntity, b: HassEntity) => {
			const rank = domainRank(a) - domainRank(b);
			if (rank !== 0) return rank;
			// The per-device cap keeps two readings of an appliance: a fridge
			// must keep its own probe, not the freezer one next to it.
			const compartment = compartmentRank(a) - compartmentRank(b);
			if (compartment !== 0) return compartment;
			return a.entity_id.localeCompare(b.entity_id);
		};

		// A room full of `unavailable` placeholders is worse than no room: keep
		// them only when the room has nothing live to show.
		const live = bucket.filter((entity) => !isUnusableState(entity));
		const pool = live.length > 0 ? live : bucket;

		const primaryGroups = new Map<string, HassEntity[]>();
		for (const entity of pool.filter((item) => !isFiller(item)).sort(order)) {
			const list = primaryGroups.get(entityDomain(entity)) ?? [];
			list.push(entity);
			primaryGroups.set(entityDomain(entity), list);
		}
		const filler = pool.filter(isFiller).sort(order);

		const picked: HassEntity[] = [];
		const readingsPerDevice = new Map<string, number>();
		const overRead = (entity: HassEntity) => {
			if (isHubReading(entity)) return false;
			if (!READ_ONLY_DOMAINS.has(entityDomain(entity))) return false;
			const key = deviceKey(entity);
			return (readingsPerDevice.get(key) ?? 0) >= MAX_READINGS_PER_DEVICE;
		};
		const pick = (entity: HassEntity) => {
			picked.push(entity);
			if (!READ_ONLY_DOMAINS.has(entityDomain(entity))) return;
			const key = deviceKey(entity);
			readingsPerDevice.set(key, (readingsPerDevice.get(key) ?? 0) + 1);
		};
		for (let round = 0; picked.length < maxTiles; round += 1) {
			let added = false;
			for (const domain of TILE_DOMAINS) {
				// A round is capped per device, not per domain: skipping only the
				// over-read entity would let the next round hide a whole appliance.
				const entity = primaryGroups
					.get(domain)
					?.slice(round)
					.find((candidate) => !overRead(candidate));
				if (!entity) continue;
				pick(entity);
				added = true;
				if (picked.length >= maxTiles) break;
			}
			if (!added) break;
		}
		for (const entity of filler) {
			if (picked.length >= MIN_ROOM_TILES) break;
			if (overRead(entity)) continue;
			pick(entity);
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

export interface HeatingLink {
	statusEntityId?: string;
	targetEntityId?: string;
}

const NON_HEATING_ROOMS = new Set(["energie", "media", "maison"]);

/**
 * The two entities a room header can summarise: a heating schedule and the
 * temperature target it drives. Both must belong to that room, so a house-wide
 * schedule never shows up on every section.
 */
export function heatingLinkFor(
	entities: Record<string, HassEntity>,
	roomKey: string,
): HeatingLink {
	const inRoom = Object.values(entities).filter(
		(entity) => roomKeyForEntity(entity) === roomKey,
	);
	const schedule = inRoom.find(
		(entity) => entityDomain(entity) === "schedule" && !isUnusableState(entity),
	);
	if (NON_HEATING_ROOMS.has(roomKey) && !schedule) return {};

	const target =
		inRoom.find(
			(entity) =>
				entityDomain(entity) === "sensor" &&
				deviceClass(entity) === "temperature" &&
				!isUnusableState(entity),
		) ??
		inRoom.find(
			(entity) =>
				entityDomain(entity) === "climate" && !isUnusableState(entity),
		);

	const link: HeatingLink = {};
	if (schedule) link.statusEntityId = schedule.entity_id;
	if (target) link.targetEntityId = target.entity_id;
	return link;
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
