import type { HassEntity } from "home-assistant-js-websocket";
import type { RoomCellSpec } from "./cardRegistry";
import { isLiveHubSensor, roomKeyForEntity } from "./rooms";
import { findVehicleStems, vehicleStemOf } from "./vehicle";

/**
 * Room cells are resolved from the entity names a home actually exposes, never
 * from a fixed entity id. Everything here is pure: the builder runs it once on
 * a new wall, and a saved room card can run it again from its own entity ids.
 *
 * Two devices of the same family (`ballon_ecs` and `ballon_ecs_2`, `frigo` and
 * `congelateur`) are separated by the longest shared slug prefix, so pairing one
 * probe with the wrong appliance is not possible when both are present.
 */

/** Appliance families that own a door, a probe and a mode switch. */
const APPLIANCE_TOKENS = [
	"refrigerateur",
	"refrigerator",
	"frigo",
	"fridge",
	"congelateur",
	"congel",
	"freezer",
	"cave",
];

/** Tokens that name an EVSE (charging station), never a vehicle. */
const EVSE_TOKENS = [
	"wallbox",
	"easee",
	"zaptec",
	"ocpp",
	"evse",
	"borne",
	"charger",
	"chargepoint",
	"charging_station",
];

/** Trailing words that name one reading of a device, not the device. */
const ROLE_TOKENS = new Set([
	"temp",
	"temperature",
	"thermo",
	"thermostat",
	"door",
	"doors",
	"porte",
	"portes",
	"ouverture",
	"opening",
	"contact",
	"eco",
	"mode",
	"state",
	"etat",
	"status",
	"statut",
	"sensor",
	"binary",
	"battery",
	"batterie",
	"power",
	"puissance",
	"watt",
	"watts",
	"energy",
	"energie",
	"voltage",
	"current",
	"courant",
	"amperage",
	"ampere",
	"amperes",
	"charging",
	"charge",
	"chargement",
	"pause",
	"resume",
	"switch",
	"toggle",
	"limit",
	"limite",
	"consigne",
	"target",
	"cible",
	"humidity",
	"humidite",
	"lock",
	"verrou",
	"open",
	"availability",
	"available",
	"connected",
	"connection",
	"plug",
	"plugged",
	"branche",
	"cable",
	"session",
	"duration",
	"duree",
	"remaining",
	"restant",
	"led",
	"rssi",
	"wifi",
	"signal",
	"firmware",
	"lamp",
	"ssid",
]);

/**
 * Words that name one compartment of an appliance, not the appliance itself: a
 * fridge-freezer exposes `..._freezer_temp` and `..._fridge_temp` under one
 * name, so both probes belong to the same cell. A compartment word is only
 * dropped when the appliance's own name precedes it, so `cuisine_congelateur`
 * never collapses into the room.
 */
const COMPARTMENT_TOKENS = new Set([
	"freezer",
	"fridge",
	"congel",
	"congelateur",
]);

/**
 * Words that name one setting of a charging station. They are dropped from the
 * right, so `wallbox_garage_max_current` and `wallbox_garage_status` stay one
 * station, while `wallbox_garage` and `wallbox_abri` never merge.
 */
const EVSE_PARAMETER_TOKENS = new Set([
	...ROLE_TOKENS,
	"description",
	"desc",
	"maximum",
	"max",
	"minimum",
	"min",
	"price",
	"cost",
	"added",
	"green",
	"grid",
	"depot",
	"solar",
	"available",
	"icp",
	"of",
	"total",
	"phase",
	"phases",
	"schedule",
]);

/** Tokens that introduce the serial number of a station's own name. */
const SERIAL_MARKERS = new Set([
	"sn",
	"serial",
	"serialno",
	"no",
	"nr",
	"numero",
	"number",
]);

/** Slug words that mark a PC / session reading worth a lock and a leave action. */
const SESSION_TOKENS = [
	"loggeduser",
	"logged_user",
	"session",
	"pc",
	"computer",
];

/**
 * The session word has to end the slug: `sensor.pc_loic_loggeduser` is the
 * session itself, `sensor.ve_cout_session_recharge` is the bill of one.
 */
const isSessionReading = (entityId: string): boolean => {
	const tokens = tokensOf(slugOf(entityId));
	return SESSION_TOKENS.includes(tokens[tokens.length - 1] ?? "");
};

/** Slug words that mark a script leaving the house. */
const LEAVE_SCRIPT = /leave|quitt|partir|depart|absence|away/;

/** Slug words that mark a script bringing the house online. */
const HOME_SCRIPT = /home_arrive|arrive|presence|maison|welcome|bienvenue/;

/** Slug words that mark a countdown/boost timer owned by an appliance. */
const BOOST_TIMER = /boost|chauff|ecs|eau_chaude|hot_water|surc/;

const LAST_CHANGED = /last_changed|last_seen|derniere|seen/;

const TRACKER = /tracker|position|location|gps|phone|watch|tag|montre/;

/** Domains that can carry a room's heating schedule. */
const SCHEDULE_DOMAINS = new Set(["sensor", "climate"]);

/** Left/right of one fixture: enough to group, not enough to merge two lamps. */
const POSITION_TOKENS = new Set([
	"gauche",
	"droite",
	"haut",
	"bas",
	"left",
	"right",
	"top",
	"bottom",
]);

/** How a merged appliance cell picks the entity that draws it. */
const FALLBACK_ORDER = [
	"sensor",
	"binary_sensor",
	"switch",
	"button",
	"number",
];

const domainOf = (entityId: string): string => entityId.split(".")[0] ?? "";

const slugOf = (entityId: string): string => entityId.split(".")[1] ?? "";

const normalize = (value: string): string =>
	value
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");

const tokensOf = (slug: string): string[] =>
	normalize(slug)
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

const namesApplianceFamily = (token: string): boolean =>
	APPLIANCE_TOKENS.includes(token);

/** A trailing word that names one reading or one compartment of a device. */
const isReadingToken = (tokens: readonly string[]): boolean => {
	const last = tokens[tokens.length - 1];
	if (ROLE_TOKENS.has(last)) return true;
	return (
		COMPARTMENT_TOKENS.has(last) &&
		tokens.slice(0, -1).some(namesApplianceFamily)
	);
};

/** The slug with every trailing role word removed: one device, one key. */
export function deviceKeyOf(entityId: string): string {
	const tokens = tokensOf(slugOf(entityId));
	while (tokens.length > 1 && isReadingToken(tokens)) tokens.pop();
	return tokens.join("_");
}

/** Trailing words that name one function of a smart display, not the display. */
const HUB_MULTI_SUFFIXES: readonly string[][] = [
	["alarm", "volume"],
	["do", "not", "disturb"],
	["signal", "strength"],
	["wi", "fi", "network"],
];

const HUB_SINGLE_SUFFIXES = new Set([
	"timers",
	"alarms",
	"reboot",
	"device",
	"update",
	"uptime",
]);

/**
 * One smart display, one key. Google Home derives `_timers`, `_alarms`,
 * `_alarm_volume`, `_do_not_disturb` and `_reboot` from the display's own name,
 * so every reading ends on the same cell. The device number stays inside the
 * key: `nesthub_1_timers` and `nesthub_2_timers` are two displays.
 */
export function hubDeviceKeyOf(entityId: string): string {
	const tokens = tokensOf(slugOf(entityId));
	let end = tokens.length;
	let changed = true;
	while (changed && end > 1) {
		changed = false;
		const tail = tokens.slice(0, end);
		const multi = HUB_MULTI_SUFFIXES.find((suffix) =>
			suffix.every(
				(token, index) => tail[end - suffix.length + index] === token,
			),
		);
		if (multi) {
			end -= multi.length;
			changed = true;
			continue;
		}
		if (HUB_SINGLE_SUFFIXES.has(tail[end - 1] ?? "")) {
			end -= 1;
			changed = true;
		}
	}
	return tokens.slice(0, end).join("_");
}

type HubRole =
	| "timers"
	| "alarms"
	| "alarm_volume"
	| "dnd"
	| "reboot"
	| "device";

/** Which function of a smart display one entity names, when it names one. */
function hubRoleOf(
	entityId: string,
	entity: HassEntity | undefined,
): HubRole | undefined {
	const slug = normalize(slugOf(entityId));
	const domain = domainOf(entityId);
	if (domain === "sensor" && /_timers$/.test(slug)) return "timers";
	if (domain === "sensor" && /_alarms$/.test(slug)) return "alarms";
	if (/_alarm_volume$/.test(slug)) return "alarm_volume";
	if (/_do_not_disturb$/.test(slug)) return "dnd";
	if (/_reboot$/.test(slug)) return "reboot";
	if (/_device$/.test(slug)) return "device";
	// An integration that names the reading without the suffix still publishes
	// `next_timer_status` / `next_alarm_status`.
	if (entity && isLiveHubSensor(entity)) {
		const attributes = entity.attributes as Record<string, unknown>;
		return typeof attributes.next_timer_status === "string"
			? "timers"
			: "alarms";
	}
	return undefined;
}

/** Room names a player may carry in another language than the room key. */
const ROOM_ALIASES: Record<string, RegExp> = {
	salon: /salon|living/,
	bureau: /bureau|office/,
	cuisine: /cuisine|kitchen/,
	chambre: /chambre|bedroom/,
	buanderie: /buanderie|laundry/,
	media: /media|sejour/,
};

/** Tokens that name a smart display without naming its room. */
const SMART_DISPLAY = /nesthub|nest_hub|google_home|home_hub/;

/**
 * The player of one display: a player of the same stem first, then a player
 * named after the room, then the room's own player so a kitchen display keeps
 * driving `media_player.cuisine`.
 */
function hubMediaPlayer(
	hubKey: string,
	roomKey: string | undefined,
	mediaPlayers: readonly string[],
	entities: Record<string, HassEntity> | undefined,
	roomMediaId: string | undefined,
): string | undefined {
	const exact = mediaPlayers.find((id) => normalize(slugOf(id)) === hubKey);
	if (exact) return exact;
	const prefixed = mediaPlayers.find((id) =>
		belongsTo(normalize(slugOf(id)), hubKey),
	);
	if (prefixed) return prefixed;

	const text = (id: string): string => {
		const name = entities?.[id]?.attributes.friendly_name;
		return `${normalize(slugOf(id))} ${typeof name === "string" ? normalize(name) : ""}`;
	};
	const roomPattern = roomKey ? ROOM_ALIASES[roomKey] : undefined;
	if (roomPattern) {
		const named = mediaPlayers.find((id) => roomPattern.test(text(id)));
		if (named) return named;
	}
	if (SMART_DISPLAY.test(hubKey)) {
		const named = mediaPlayers.find((id) => text(id).includes(hubKey));
		if (named) return named;
	}
	return roomMediaId;
}

/**
 * What a display card pre-selects among its own entities: the countdowns, the
 * settings Google Home derives from the display's name — never the IP sensor,
 * which belongs to the network, not to the card.
 */
const HUB_RELATED_ROLES: ReadonlySet<HubRole> = new Set<HubRole>([
	"timers",
	"alarms",
	"alarm_volume",
	"dnd",
	"reboot",
]);

/**
 * Whether one entity can be the face of a smart display card: its player, or
 * one of the two readings a display counts down. Its volume, do-not-disturb and
 * reboot controls are settings of that card, so they are neither a card of
 * their own nor a meaningful first choice in a list of 900 house sensors.
 */
export function isSmartDisplayPrimaryCandidate(entityId: string): boolean {
	if (domainOf(entityId) === "media_player") return true;
	const role = hubRoleOf(entityId, undefined);
	return role === "timers" || role === "alarms";
}

/** The room a hub key names, when the display is named after its room. */
function hubRoomOf(hubKey: string): string | undefined {
	return Object.keys(ROOM_ALIASES).find((room) =>
		ROOM_ALIASES[room].test(hubKey),
	);
}

/**
 * The entities a display card should pre-check when the user picks one of them
 * in `AddCardDialog`. Siblings are matched on the same key the room resolver
 * uses, so `cuisine` never borrows `salon` and `nesthub_1` never borrows
 * `nesthub_2`; the player is then picked with the room cell's own rules.
 */
export function suggestedNestHubRelatedIds(
	primaryEntityId: string,
	candidates: ReadonlyArray<{ entityId: string; friendlyName: string }>,
): string[] {
	const hubKey = normalize(hubDeviceKeyOf(primaryEntityId));
	const suggested: string[] = [];
	const seen = new Set<string>([primaryEntityId]);
	const take = (entityId: string): void => {
		if (seen.has(entityId)) return;
		seen.add(entityId);
		suggested.push(entityId);
	};

	for (const candidate of candidates) {
		const role = hubRoleOf(candidate.entityId, undefined);
		if (!role || !HUB_RELATED_ROLES.has(role)) continue;
		if (normalize(hubDeviceKeyOf(candidate.entityId)) !== hubKey) continue;
		take(candidate.entityId);
	}

	if (domainOf(primaryEntityId) === "media_player") return suggested;

	// The player is matched from the candidates alone: the dialog subscribes one
	// domain list, so the store is not available here.
	const players: string[] = [];
	const names: Record<string, HassEntity> = {};
	for (const candidate of candidates) {
		if (domainOf(candidate.entityId) !== "media_player") continue;
		players.push(candidate.entityId);
		names[candidate.entityId] = {
			entity_id: candidate.entityId,
			attributes: { friendly_name: candidate.friendlyName },
		} as unknown as HassEntity;
	}
	const player = hubMediaPlayer(
		hubKey,
		hubRoomOf(hubKey),
		players,
		names,
		undefined,
	);
	if (player) take(player);
	return suggested;
}

const isSerialToken = (tokens: readonly string[], index: number): boolean => {
	const token = tokens[index] ?? "";
	if (!/^\d+$/.test(token)) return false;
	// `wallbox_1` is a station's number, `sn_1331158` its serial.
	return SERIAL_MARKERS.has(tokens[index - 1] ?? "") || token.length >= 3;
};

/**
 * One charging station, one key. A serial number ends the station's name, so
 * every reading an OCPP integration derives from it — power, status, current
 * limit, lock, pause/resume — lands on the same cell. Leading words of a
 * serialised station (`button.jardin_wallbox_…`) are not part of its name.
 */
export function evseDeviceKeyOf(entityId: string): string {
	const tokens = tokensOf(slugOf(entityId));
	const evseIndex = tokens.findIndex((token) => EVSE_TOKENS.includes(token));
	if (evseIndex < 0) return deviceKeyOf(entityId);

	const serialIndex = tokens.findIndex(
		(_token, index) => index > evseIndex && isSerialToken(tokens, index),
	);
	if (serialIndex > evseIndex) {
		return tokens.slice(evseIndex, serialIndex + 1).join("_");
	}

	let end = tokens.length;
	while (end > evseIndex + 1) {
		const token = tokens[end - 1] ?? "";
		const repeated = tokens.slice(0, end - 1).includes(token);
		if (!EVSE_PARAMETER_TOKENS.has(token) && !repeated) break;
		end -= 1;
	}
	return tokens.slice(0, end).join("_");
}

/** Same key, but a left/right pair of one fixture groups together. */
function lightGroupKey(entityId: string): string {
	const tokens = tokensOf(slugOf(entityId));
	while (
		tokens.length > 1 &&
		(ROLE_TOKENS.has(tokens[tokens.length - 1]) ||
			POSITION_TOKENS.has(tokens[tokens.length - 1]))
	) {
		tokens.pop();
	}
	return tokens.join("_");
}

/** Whether an entity slug belongs to the device named by `ownerSlug`. */
const belongsTo = (candidateSlug: string, ownerSlug: string): boolean =>
	Boolean(ownerSlug) &&
	(candidateSlug === ownerSlug || candidateSlug.startsWith(`${ownerSlug}_`));

const deviceClass = (entity: HassEntity | undefined): string => {
	const value = entity?.attributes.device_class;
	return typeof value === "string" ? value : "";
};

const hasToken = (entityId: string, tokens: readonly string[]): boolean =>
	tokensOf(slugOf(entityId)).some((token) => tokens.includes(token));

const matches = (entityId: string, pattern: RegExp): boolean =>
	pattern.test(normalize(slugOf(entityId)));

/** Longest owner of a slug: two boilers must not share the first one. */
function longestOwner(
	candidateSlug: string,
	owners: readonly string[],
): string | undefined {
	let match: string | undefined;
	for (const owner of owners) {
		if (!belongsTo(candidateSlug, owner)) continue;
		if (!match || owner.length > match.length) match = owner;
	}
	return match;
}

function groupByKey(
	ids: readonly string[],
	keyOf: (id: string) => string | undefined,
): Map<string, string[]> {
	const groups = new Map<string, string[]>();
	for (const id of ids) {
		const key = keyOf(id);
		if (!key) continue;
		const list = groups.get(key) ?? [];
		list.push(id);
		groups.set(key, list);
	}
	return groups;
}

/** A cold appliance owns its probe, its door and its zone. */
const APPLIANCE_PROBE = /temp|thermo|probe|sonde/;
const APPLIANCE_DOOR = /door|doors|porte|portes|ouverture|contact/;
const APPLIANCE_TEXT = /freezer|congel/;

const isApplianceAnchor = (
	entityId: string,
	entities: Record<string, HassEntity> | undefined,
): boolean => {
	const domain = domainOf(entityId);
	if (domain === "climate") return true;
	const slug = normalize(slugOf(entityId));
	if (domain === "sensor") {
		return (
			APPLIANCE_PROBE.test(slug) ||
			deviceClass(entities?.[entityId]) === "temperature"
		);
	}
	if (domain === "binary_sensor") {
		return (
			APPLIANCE_DOOR.test(slug) || deviceClass(entities?.[entityId]) === "door"
		);
	}
	return false;
};

/**
 * The stems of the cold appliances of a home. A stem comes from the readings
 * that name the appliance — its probe, its door, its zone — so a `..._ice_plus`
 * switch or a `..._ssid` sensor joins its fridge instead of drawing a second
 * one. An appliance nobody measures keeps its own name.
 */
function applianceStemsOf(
	ids: readonly string[],
	entities: Record<string, HassEntity> | undefined,
): string[] {
	const stems = new Set<string>();
	for (const id of ids) {
		if (isApplianceAnchor(id, entities)) stems.add(deviceKeyOf(id));
	}
	const known = [...stems];
	for (const id of ids) {
		if (!longestOwner(normalize(slugOf(id)), known)) {
			stems.add(deviceKeyOf(id));
		}
	}
	return [...stems]
		.filter(Boolean)
		.sort((a, b) => a.length - b.length || a.localeCompare(b));
}

interface Grouping {
	/** The member that represents each member's cell. */
	primaryOf: Map<string, string>;
	/** Every member of the group that owns each member. */
	membersOf: Map<string, string[]>;
}

function emptyGrouping(): Grouping {
	return { primaryOf: new Map(), membersOf: new Map() };
}

/**
 * One group per device: the members present in the room keep the room's order,
 * and the representative is picked from those members only, so a door sensor
 * alone still gets a cell without its probe.
 */
function assignGroup(
	grouping: Grouping,
	members: readonly string[],
	roomSet: ReadonlySet<string>,
	prefer: (present: string[]) => string | undefined,
): void {
	const present = members.filter((id) => roomSet.has(id));
	if (present.length === 0) return;
	const primary = prefer(present) ?? present[0];
	for (const member of present) {
		grouping.primaryOf.set(member, primary);
		grouping.membersOf.set(member, [...members]);
	}
}

/** Preference for a merged appliance cell: probe first, then door, then mode. */
function pickApplianceRepresentative(
	present: readonly string[],
	entities: Record<string, HassEntity> | undefined,
): string {
	const score = (id: string): number => {
		const domain = domainOf(id);
		const slug = normalize(slugOf(id));
		// A fridge-freezer shows its fridge: the freezer probe is the second
		// reading of the same cell, never its face.
		const compartment = APPLIANCE_TEXT.test(slug) ? 5 : 0;
		if (domain === "sensor" && deviceClass(entities?.[id]) === "temperature") {
			return 100 - compartment;
		}
		if (domain === "sensor" && /temp|thermo/.test(slug))
			return 90 - compartment;
		if (domain === "sensor") return 60 - compartment;
		if (domain === "climate") return 40 - compartment;
		if (domain === "binary_sensor" && deviceClass(entities?.[id]) === "door") {
			return 30;
		}
		if (domain === "binary_sensor") return 25;
		if (domain === "switch") return 20;
		return FALLBACK_ORDER.indexOf(domain) >= 0 ? 10 : 0;
	};
	return [...present].sort(
		(a, b) => score(b) - score(a) || a.localeCompare(b),
	)[0];
}

/** Status words of a station, strongest first; a meter never passes for one. */
const EVSE_STATE_WORDS: readonly [string, number][] = [
	["status", 100],
	["statut", 100],
	["state", 90],
	["mode", 90],
	["connected", 90],
	["plug", 90],
	["plugged", 90],
	["connection", 90],
	["description", 80],
];

const EVSE_CHARGE_TOKENS = new Set([
	"charge",
	"charging",
	"recharge",
	"session",
]);

/** How strongly a reading names the station's state, `0` when it is a meter. */
function evseStateScore(entityId: string): number {
	if (domainOf(entityId) !== "sensor") return 0;
	const tokens = tokensOf(slugOf(entityId));
	// `state_of_charge` is a battery meter that happens to say "state".
	if (tokens.includes("of") || tokens.includes("soc")) return 0;
	let score = 0;
	for (const token of tokens) {
		const match = EVSE_STATE_WORDS.find(([word]) => word === token);
		if (match) score = Math.max(score, match[1]);
	}
	return score;
}

/** The station's own state reading, when the store has one. */
function evseStateReading(members: readonly string[]): string | undefined {
	return members
		.filter((id) => evseStateScore(id) > 0)
		.sort(
			(a, b) => evseStateScore(b) - evseStateScore(a) || a.localeCompare(b),
		)[0];
}

/**
 * Preference for a merged station cell: its own state first, then the charging
 * reading, then the controls. A charger that only exposes a lock still gets a
 * cell.
 */
function pickEvseRepresentative(present: readonly string[]): string {
	const score = (id: string): number => {
		const domain = domainOf(id);
		const state = evseStateScore(id);
		if (state > 0) return state;
		if (
			domain === "sensor" &&
			tokensOf(slugOf(id)).some((token) => EVSE_CHARGE_TOKENS.has(token))
		) {
			return 70;
		}
		if (domain === "sensor") return 60;
		if (["switch", "input_boolean", "button"].includes(domain)) return 50;
		if (["number", "input_number"].includes(domain)) return 40;
		if (domain === "lock") return 30;
		return FALLBACK_ORDER.indexOf(domain) >= 0 ? 10 : 0;
	};
	return [...present].sort(
		(a, b) => score(b) - score(a) || a.localeCompare(b),
	)[0];
}

interface WaterHeaterParts {
	temperatureSensorId?: string;
	chargingBinaryId?: string;
	targetNumberId?: string;
	secondaryEntityIds: string[];
}

/**
 * The probe, the charging contact and the setpoint of a boiler usually live in
 * their own entities (Viessmann, Atlantic, Thermor all differ). Each part is
 * optional: the card reads `current_temperature` / `temperature` otherwise.
 */
function waterHeaterParts(
	primaryId: string,
	pool: readonly string[],
	entities: Record<string, HassEntity> | undefined,
	used: ReadonlySet<string>,
): WaterHeaterParts {
	const ownerSlug = normalize(slugOf(primaryId));
	const otherOwners = pool
		.filter(
			(id) =>
				id !== primaryId &&
				domainOf(id) === "water_heater" &&
				normalize(slugOf(id)).length > ownerSlug.length,
		)
		.map((id) => normalize(slugOf(id)));

	const candidate = (id: string) =>
		id !== primaryId &&
		!used.has(id) &&
		["sensor", "binary_sensor", "number", "input_number"].includes(
			domainOf(id),
		) &&
		belongsTo(normalize(slugOf(id)), ownerSlug) &&
		longestOwner(normalize(slugOf(id)), [ownerSlug, ...otherOwners]) ===
			ownerSlug;

	const owned = pool.filter(candidate);
	const temperatureSensorId = owned.find(
		(id) =>
			domainOf(id) === "sensor" &&
			(deviceClass(entities?.[id]) === "temperature" ||
				/temp|thermo|probe|sonde/.test(normalize(slugOf(id)))),
	);
	const chargingBinaryId = owned.find(
		(id) =>
			domainOf(id) === "binary_sensor" &&
			/heating|chauff|charging|running|heat/.test(normalize(slugOf(id))),
	);
	const targetNumberId = owned.find(
		(id) =>
			["number", "input_number"].includes(domainOf(id)) &&
			/temp|consigne|target|cible/.test(normalize(slugOf(id))),
	);

	return {
		temperatureSensorId,
		chargingBinaryId,
		targetNumberId,
		secondaryEntityIds: owned.filter(
			(id) =>
				id !== temperatureSensorId &&
				id !== chargingBinaryId &&
				id !== targetNumberId,
		),
	};
}

interface EvParts {
	powerEntityId?: string;
	statusEntityId?: string;
	toggleEntityId?: string;
	currentLimitEntityId?: string;
	secondaryEntityIds: string[];
}

function evParts(members: readonly string[], primaryId: string): EvParts {
	const others = members.filter((id) => id !== primaryId);
	const powerEntityId = others.find(
		(id) =>
			domainOf(id) === "sensor" &&
			/power|puissance|watt/.test(normalize(slugOf(id))),
	);
	// The tile may fall back to a reading when the room list is capped: the
	// station's own state still names the card.
	const statusReading = evseStateReading(members);
	const statusEntityId =
		statusReading === primaryId ? undefined : statusReading;
	const toggles = others.filter(
		(id) =>
			["switch", "input_boolean", "button"].includes(domainOf(id)) &&
			/pause|charge|resume|on_off|toggle|enable/.test(normalize(slugOf(id))),
	);
	// A switch reports both ways; a button only fires, so it is the fallback.
	const toggleEntityId =
		toggles.find((id) => domainOf(id) !== "button") ?? toggles[0];
	const currentLimitEntityId = others.find(
		(id) =>
			["number", "input_number"].includes(domainOf(id)) &&
			/current|limit|courant|amper|ampere/.test(normalize(slugOf(id))),
	);
	return {
		powerEntityId,
		statusEntityId,
		toggleEntityId,
		currentLimitEntityId,
		secondaryEntityIds: others.filter(
			(id) =>
				id !== powerEntityId &&
				id !== statusEntityId &&
				id !== toggleEntityId &&
				id !== currentLimitEntityId,
		),
	};
}

/** A person's optional `sensor.<slug>_last_changed` / tracker partner. */
function personPartners(
	primaryId: string,
	pool: readonly string[],
	pattern: RegExp,
): string | undefined {
	const slug = normalize(slugOf(primaryId));
	const otherPeople = pool
		.filter((id) => domainOf(id) === "person" && id !== primaryId)
		.map((id) => normalize(slugOf(id)));
	return pool.find((id) => {
		if (id === primaryId) return false;
		if (!["sensor", "device_tracker"].includes(domainOf(id))) return false;
		const candidate = normalize(slugOf(id));
		if (!belongsTo(candidate, slug)) return false;
		// `person.emma` must not take `sensor.emma_2_last_changed`.
		if (longestOwner(candidate, [slug, ...otherPeople]) !== slug) return false;
		return pattern.test(candidate);
	});
}

/**
 * Resolves one spec per room cell. `allEntities` unlocks the sibling readings a
 * cell can borrow; without it, a cell still resolves from its own id alone, so a
 * saved dashboard keeps working.
 */
export function resolveRoomCells(
	roomKey: string | undefined,
	entityIds: readonly string[],
	allEntities: Record<string, HassEntity> = {},
	explicitSpecs?: Record<string, RoomCellSpec>,
): RoomCellSpec[] {
	if (explicitSpecs && Object.keys(explicitSpecs).length > 0) {
		const ordered: RoomCellSpec[] = [];
		const seen = new Set<string>();
		const cellKey = (spec: RoomCellSpec) => spec.cellId ?? spec.entityId;
		for (const id of entityIds) {
			const spec = explicitSpecs[id];
			if (!spec || seen.has(cellKey(spec))) continue;
			ordered.push(spec);
			seen.add(cellKey(spec));
		}
		for (const spec of Object.values(explicitSpecs)) {
			if (seen.has(cellKey(spec))) continue;
			ordered.push(spec);
			seen.add(cellKey(spec));
		}
		return ordered;
	}

	const roomIds = [...new Set(entityIds.filter(Boolean))];
	if (roomIds.length === 0) return [];

	const roomSet = new Set(roomIds);
	const entities =
		Object.keys(allEntities).length > 0 ? allEntities : undefined;
	// Without the whole store, the room's own ids still form their devices: a
	// saved dashboard keeps its wallbox as one cell, not three.
	const pool = entities ? Object.keys(entities).sort() : [...roomIds].sort();
	const vehicleStems = entities
		? findVehicleStems(Object.values(entities))
		: [];
	const vehicleOwned = (id: string) =>
		vehicleStemOf(id, vehicleStems) !== undefined;

	const grouping = emptyGrouping();
	/** Which composite cell each entity feeds, when it feeds one. */
	const cellKindOf = new Map<string, "fridge" | "ev_charger">();

	const applianceIds = pool.filter(
		(id) => !vehicleOwned(id) && hasToken(id, APPLIANCE_TOKENS),
	);
	const applianceStems = applianceStemsOf(applianceIds, entities);
	const applianceOwnerOf = (id: string) =>
		longestOwner(normalize(slugOf(id)), applianceStems);
	for (const members of groupByKey(applianceIds, applianceOwnerOf).values()) {
		assignGroup(grouping, members, roomSet, (present) =>
			pickApplianceRepresentative(present, entities),
		);
		for (const member of members) cellKindOf.set(member, "fridge");
	}

	const evseIds = pool.filter(
		(id) => !vehicleOwned(id) && hasToken(id, EVSE_TOKENS),
	);
	for (const members of groupByKey(evseIds, evseDeviceKeyOf).values()) {
		assignGroup(grouping, members, roomSet, pickEvseRepresentative);
		for (const member of members) cellKindOf.set(member, "ev_charger");
	}

	const scheduleId = pool.find(
		(id) =>
			domainOf(id) === "schedule" &&
			roomKey !== undefined &&
			Boolean(allEntities[id]) &&
			roomKeyForEntity(allEntities[id]) === roomKey,
	);
	const roomMediaId = pool.find(
		(id) => domainOf(id) === "media_player" && roomSet.has(id),
	);
	const roomLockId = pool.find(
		(id) => domainOf(id) === "lock" && roomSet.has(id),
	);
	const leaveScriptId = pool.find(
		(id) => domainOf(id) === "script" && matches(id, LEAVE_SCRIPT),
	);
	const scheduleFor = (id: string) =>
		scheduleId && SCHEDULE_DOMAINS.has(domainOf(id)) ? scheduleId : undefined;

	// --- One cell per smart display, with the player and the settings Google
	// Home derives from the display's own name.
	const hubGroups = groupByKey(
		pool.filter((id) => !vehicleOwned(id) && hubRoleOf(id, entities?.[id])),
		hubDeviceKeyOf,
	);
	const hubMediaPlayers = pool.filter((id) => domainOf(id) === "media_player");
	const hubSpecs = new Map<string, RoomCellSpec>();
	const hubOwned = new Set<string>();
	for (const [hubKey, members] of hubGroups) {
		const present = members.filter((id) => roomSet.has(id));
		if (present.length === 0) continue;
		const withRole = (role: HubRole) =>
			members.find((id) => hubRoleOf(id, entities?.[id]) === role);
		// A hub shows its countdown first: the timers reading is its face.
		const anchor =
			present.find((id) => hubRoleOf(id, entities?.[id]) === "timers") ??
			present.find((id) => hubRoleOf(id, entities?.[id]) === "alarms") ??
			present[0];
		const spec: RoomCellSpec = { kind: "nest_hub", entityId: anchor };
		const timers = withRole("timers");
		const alarms = withRole("alarms");
		const alarmVolume = withRole("alarm_volume");
		const dnd = withRole("dnd");
		const reboot = withRole("reboot");
		const mediaPlayer = hubMediaPlayer(
			hubKey,
			roomKey,
			hubMediaPlayers,
			entities,
			roomMediaId,
		);
		if (timers) spec.timersEntityId = timers;
		if (alarms) spec.alarmsEntityId = alarms;
		if (alarmVolume) spec.alarmVolumeEntityId = alarmVolume;
		if (dnd) spec.dndSwitchEntityId = dnd;
		if (reboot) spec.rebootButtonEntityId = reboot;
		if (mediaPlayer) {
			spec.mediaPlayerEntityId = mediaPlayer;
			// The sensor card drives the room's player through this id; a saved
			// dashboard that predates the hub cell keeps its tap target.
			spec.tapTargetEntityId = mediaPlayer;
		}
		hubSpecs.set(anchor, spec);
		for (const member of members) hubOwned.add(member);
	}

	const vehicleSpec = (id: string): RoomCellSpec | undefined => {
		const stem = vehicleStemOf(id, vehicleStems);
		if (!stem) return undefined;
		// A second vehicle named `<stem>_2` must not borrow the first one's
		// sensors: both membership and the lock follow the same stem.
		const owned = (other: string) =>
			vehicleStemOf(other, vehicleStems) === stem;
		const members = pool.filter(owned);
		const lock = members.find(
			(other) =>
				domainOf(other) === "lock" &&
				normalize(slugOf(other)) === `${normalize(stem)}_lock`,
		);
		const primary = lock ?? id;
		return {
			kind: "vehicle_cell",
			entityId: primary,
			secondaryEntityIds: members.filter((other) => other !== primary),
		};
	};

	// A boiler owns its probe and its contact before any cell is drawn: a sensor
	// that reads the tank must not also become a sensor tile next to it.
	const waterHeaterSpecs = new Map<string, RoomCellSpec>();
	const heaterOwned = new Set<string>();
	for (const id of roomIds) {
		if (domainOf(id) !== "water_heater") continue;
		const parts = waterHeaterParts(id, pool, entities, new Set());
		const spec: RoomCellSpec = {
			kind: "water_heater",
			entityId: id,
			scheduleEntityId: scheduleFor(id),
			...parts,
		};
		waterHeaterSpecs.set(id, spec);
		for (const owned of [
			parts.temperatureSensorId,
			parts.chargingBinaryId,
			parts.targetNumberId,
			...parts.secondaryEntityIds,
		]) {
			if (owned) heaterOwned.add(owned);
		}
	}

	const specs: RoomCellSpec[] = [];
	const emitted = new Set<string>();

	for (const id of roomIds) {
		const primary = grouping.primaryOf.get(id) ?? id;
		if (primary !== id || emitted.has(id)) continue;
		if (heaterOwned.has(id)) continue;
		emitted.add(id);

		const hub = hubSpecs.get(id);
		if (hub) {
			specs.push(hub);
			continue;
		}
		// A control the hub cell already owns is not a tile of its own.
		if (hubOwned.has(id)) continue;

		const vehicle = vehicleSpec(id);
		if (vehicle) {
			if (vehicle.entityId === id || !emitted.has(vehicle.entityId)) {
				specs.push(vehicle);
				emitted.add(vehicle.entityId);
			}
			continue;
		}

		const heater = waterHeaterSpecs.get(id);
		if (heater) {
			specs.push(heater);
			continue;
		}

		const kind = cellKindOf.get(id);
		const groupMembers = grouping.membersOf.get(id) ?? [];

		if (kind === "fridge" && groupMembers.length > 0) {
			const others = groupMembers.filter((member) => member !== id);
			const doorEntityId = others.find(
				(member) =>
					domainOf(member) === "binary_sensor" &&
					(deviceClass(allEntities[member]) === "door" ||
						/door|porte|ouverture|contact/.test(normalize(slugOf(member)))),
			);
			const ecoSwitchEntityId =
				others.find(
					(member) =>
						["switch", "input_boolean"].includes(domainOf(member)) &&
						/eco|mode/.test(normalize(slugOf(member))),
				) ??
				others.find((member) =>
					["switch", "input_boolean"].includes(domainOf(member)),
				);
			specs.push({
				kind: "fridge",
				entityId: id,
				doorEntityId,
				ecoSwitchEntityId,
				secondaryEntityIds: others.filter(
					(member) => member !== doorEntityId && member !== ecoSwitchEntityId,
				),
			});
			continue;
		}

		if (kind === "ev_charger" && groupMembers.length > 0) {
			specs.push({
				kind: "ev_charger",
				entityId: id,
				...evParts(groupMembers, id),
			});
			continue;
		}

		if (domainOf(id) === "person") {
			specs.push({
				kind: "person",
				entityId: id,
				lastChangedEntityId: personPartners(id, pool, LAST_CHANGED),
				trackerEntityId: personPartners(id, pool, TRACKER),
			});
			continue;
		}

		const spec: RoomCellSpec = { kind: "domain", entityId: id };
		const schedule = scheduleFor(id);
		if (schedule) spec.scheduleEntityId = schedule;
		if (
			domainOf(id) === "sensor" &&
			/timer|minuteur|nesthub|display|ecran|kiosk/.test(
				normalize(slugOf(id)),
			) &&
			roomMediaId
		) {
			spec.tapTargetEntityId = roomMediaId;
		}
		if (domainOf(id) === "sensor" && isSessionReading(id)) {
			if (roomLockId) spec.lockEntityId = roomLockId;
			if (leaveScriptId) spec.leaveScriptEntityId = leaveScriptId;
		}
		if (domainOf(id) === "script" && matches(id, HOME_SCRIPT)) {
			spec.stateDisplay = "Auto";
			spec.disableHoldModal = true;
		}
		if (domainOf(id) === "timer" && matches(id, BOOST_TIMER)) {
			// A boost timer has a fixed evening window: starting it by hand would
			// fight the automation that owns it.
			spec.lockedHours = [19, 23];
			spec.idleLabel = "En attente";
			const stem = tokensOf(slugOf(id))[0] ?? "";
			const script = pool.find(
				(other) =>
					domainOf(other) === "script" &&
					stem !== "" &&
					normalize(slugOf(other)).includes(stem) &&
					/boost|eau_chaude|ecs|hot_water/.test(normalize(slugOf(other))),
			);
			if (script) spec.startScriptEntityId = script;
		}
		specs.push(spec);
	}

	// --- One group of lights per device, so a three-lamp ceiling is one cell.
	const lightGroups = new Map<string, string[]>();
	for (const id of roomIds) {
		if (domainOf(id) !== "light") continue;
		if ((grouping.primaryOf.get(id) ?? id) !== id) continue;
		const key = lightGroupKey(id);
		const list = lightGroups.get(key) ?? [];
		list.push(id);
		lightGroups.set(key, list);
	}
	const lightGroupSpecs: RoomCellSpec[] = [];
	const groupedLights = new Set<string>();
	for (const group of lightGroups.values()) {
		if (group.length < 2) continue;
		lightGroupSpecs.push({
			kind: "group_light",
			entityId: group[0],
			entityIds: group,
		});
		for (const id of group) groupedLights.add(id);
	}
	if (lightGroupSpecs.length > 0) {
		const kept = specs.filter(
			(spec) => !(spec.kind === "domain" && groupedLights.has(spec.entityId)),
		);
		specs.length = 0;
		specs.push(...lightGroupSpecs, ...kept);
	}

	// --- A thin kitchen offers its own sheet through two shortcuts, never more.
	if (roomKey === "cuisine" && specs.length > 0 && specs.length < 4) {
		const light = roomIds.find((id) => domainOf(id) === "light");
		const heating = roomIds.find((id) =>
			["climate", "water_heater"].includes(domainOf(id)),
		);
		if (light) {
			specs.push({
				kind: "shortcut",
				cellId: `${roomKey}-shortcut-eclairage`,
				entityId: light,
				labelOverride: "Éclairage",
			});
		}
		if (heating) {
			specs.push({
				kind: "shortcut",
				cellId: `${roomKey}-shortcut-chauffage`,
				entityId: heating,
				labelOverride: "Chauffage",
			});
		}
	}

	return specs;
}

export interface VehicleRoomCell {
	/** Vehicle stem, so the builder can skip its standalone card. */
	stem: string;
	roomKey: string;
	spec: RoomCellSpec;
}

/**
 * Vehicles are never room tiles, so `groupByRoom` cannot put them in a room: a
 * garage would show every reading around the car except the car. A stem whose
 * own entities name a room belongs to that room, with the same ownership rules
 * the resolver applies, so `<stem>_2` never borrows the first vehicle's lock.
 */
export function vehicleRoomCells(
	entities: Record<string, HassEntity>,
): VehicleRoomCell[] {
	const all = Object.values(entities);
	const stems = findVehicleStems(all);
	if (stems.length === 0) return [];

	const pool = all.map((entity) => entity.entity_id).sort();
	const cells: VehicleRoomCell[] = [];

	for (const stem of stems) {
		const owned = (id: string) => vehicleStemOf(id, stems) === stem;
		const members = pool.filter(owned);
		if (members.length === 0) continue;

		// The room most of the vehicle's entities name wins; ties go to the
		// first key alphabetically, so a store always renders the same wall.
		const votes = new Map<string, number>();
		for (const id of members) {
			const room = roomKeyForEntity(entities[id]);
			if (room) votes.set(room, (votes.get(room) ?? 0) + 1);
		}
		const ranked = [...votes.entries()].sort(
			(a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
		);
		const roomKey = ranked[0]?.[0];
		if (!roomKey) continue;

		const lockSlug = `${normalize(stem)}_lock`;
		const lock = members.find(
			(id) => domainOf(id) === "lock" && normalize(slugOf(id)) === lockSlug,
		);
		const primary = lock ?? members[0];
		if (!primary) continue;

		cells.push({
			stem,
			roomKey,
			spec: {
				kind: "vehicle_cell",
				entityId: primary,
				secondaryEntityIds: members.filter((id) => id !== primary),
			},
		});
	}

	return cells;
}

/**
 * `CardConfig.cellSpecs`: the representative id is the record key. */
export function toCellSpecRecord(
	specs: readonly RoomCellSpec[],
): Record<string, RoomCellSpec> | undefined {
	if (specs.length === 0) return undefined;
	const record: Record<string, RoomCellSpec> = {};
	for (const spec of specs) record[spec.cellId ?? spec.entityId] = spec;
	return record;
}

/**
 * A standalone card built by `AddCardDialog` carries whatever related entities
 * the user picked. Their domain says which role each one plays, so a second
 * boiler or a second charging station never borrows the first one's probe.
 * The card's own title follows it into the section as the cell's label.
 */
export function specForStandaloneCard(
	type: string,
	entityId: string,
	relatedEntityIds?: readonly string[],
	titleOverride?: string,
): RoomCellSpec | undefined {
	const related = [...(relatedEntityIds ?? [])];
	const pick = (domains: readonly string[], pattern?: RegExp) =>
		related.find((id) => {
			if (!domains.includes(domainOf(id))) return false;
			return pattern ? pattern.test(normalize(slugOf(id))) : true;
		});

	let spec: RoomCellSpec | undefined;
	if (type === "water_heater") {
		spec = {
			kind: "water_heater",
			entityId,
			temperatureSensorId: pick(["sensor"]),
			chargingBinaryId: pick(["binary_sensor"]),
			targetNumberId: pick(["number", "input_number"]),
		};
	} else if (type === "ev_charger") {
		spec = {
			kind: "ev_charger",
			entityId,
			powerEntityId: pick(["sensor"], /power|puissance|watt/),
			statusEntityId: pick(["sensor"], /status|statut|state|mode/),
			toggleEntityId: pick(["switch", "button"]),
			currentLimitEntityId: pick(["number", "input_number"]),
		};
	} else if (type === "fridge") {
		spec = {
			kind: "fridge",
			entityId,
			doorEntityId: pick(["binary_sensor"]),
			ecoSwitchEntityId: pick(["switch", "input_boolean"]),
		};
	} else if (type === "nest_hub") {
		// Any of the roles can be the entity the user picked: the others keep
		// their slot, so a single selected display still renders.
		const role = hubRoleOf(entityId, undefined);
		const hubSpec: RoomCellSpec = {
			kind: "nest_hub",
			entityId,
			timersEntityId:
				role === "timers" ? entityId : pick(["sensor"], /_timers$/),
			alarmsEntityId:
				role === "alarms" ? entityId : pick(["sensor"], /_alarms$/),
			mediaPlayerEntityId:
				domainOf(entityId) === "media_player"
					? entityId
					: pick(["media_player"]),
			alarmVolumeEntityId:
				role === "alarm_volume"
					? entityId
					: pick(["number", "input_number"], /alarm_volume/),
			dndSwitchEntityId:
				role === "dnd"
					? entityId
					: pick(["switch", "input_boolean"], /do_not_disturb/),
			rebootButtonEntityId:
				role === "reboot" ? entityId : pick(["button"], /reboot/),
		};
		// A partner the user did not pick stays absent, not `undefined`.
		for (const key of [
			"timersEntityId",
			"alarmsEntityId",
			"mediaPlayerEntityId",
			"alarmVolumeEntityId",
			"dndSwitchEntityId",
			"rebootButtonEntityId",
		] as const) {
			if (!hubSpec[key]) delete hubSpec[key];
		}
		spec = hubSpec;
	} else if (type === "person") {
		spec = {
			kind: "person",
			entityId,
			lastChangedEntityId: pick(["sensor"], /last_changed|last_seen|seen/),
			trackerEntityId: pick(["device_tracker"]),
		};
	} else if (type === "car") {
		spec = {
			kind: "vehicle_cell",
			entityId,
			...(related.length > 0 ? { secondaryEntityIds: [...related] } : {}),
		};
	}

	// A card renamed on the wall keeps its name once it is a section cell.
	const label = titleOverride?.trim();
	if (spec && label) spec.labelOverride = label;
	return spec;
}
