import type { HassEntity } from "home-assistant-js-websocket";
import type { CardRegistryEntry, RoomCellSpec } from "./cardRegistry";
import {
	deviceKeyOf,
	evseDeviceKeyOf,
	hubDeviceKeyOf,
	resolveRoomCells,
	suggestedNestHubRelatedIds,
	toCellSpecRecord,
	vehicleRoomCells,
} from "./roomCellSpecs";
import {
	groupByRoom,
	type HeatingLink,
	heatingLinkFor,
	isLiveHubSensor,
	isRoomTile,
	roomKeyForLabel,
	roomNameForKey,
} from "./rooms";
import { findVehicleStems, vehicleStemOf } from "./vehicle";

/**
 * The devices and rooms a home actually exposes, as the rows a picker draws.
 *
 * Everything here is pure: the dialogs hand it the device registry, the entity
 * registry and the live store, and get back a catalogue they can filter. The
 * builder never emits an entity id it did not find in the store, so a picker
 * cannot add a card pointing at something a wall does not have.
 *
 * Two integrations commonly describe one display — Google Home publishes the
 * timers and the settings, Cast publishes the player, under two device ids. The
 * catalogue merges those pairs, because a user picks "the kitchen display", not
 * "two half displays".
 */

export interface HaDeviceEntry {
	id: string;
	name?: string | null;
	name_by_user?: string | null;
	manufacturer?: string | null;
	model?: string | null;
	area_id?: string | null;
}

export interface HaRegistryEntity {
	/** entity_id */
	ei: string;
	/** device_id */
	di?: string | null;
	/** platform (e.g. "google_home", "cast") */
	pl?: string | null;
	/** the entity's own area_id */
	ai?: string | null;
	/** hidden_by */
	hb?: boolean;
	/** entity name */
	en?: string | null;
}

export interface HaAreaEntry {
	area_id: string;
	name: string;
}

export interface DeviceGroup {
	id: string;
	name: string;
	manufacturer?: string;
	model?: string;
	areaId?: string;
	entityIds: string[];
}

export interface DeviceCandidate {
	deviceId: string;
	name: string;
	/** e.g. "Google • Google Nest Hub • 5 entités" or "4 entités". */
	subtitle: string;
	primaryEntityId: string;
	relatedEntityIds: string[];
	entityIds: string[];
}

export interface AreaCandidate {
	areaId: string;
	name: string;
	subtitle: string;
	entityId: string;
	entityIds: string[];
	roomKey?: string;
	cellSpecs?: Record<string, RoomCellSpec>;
	relatedEntityIds?: string[];
	statusEntityId?: string;
	targetEntityId?: string;
}

const EMPTY_ENTITIES: Record<string, HassEntity> = {};

const domainOf = (entityId: string): string => entityId.split(".")[0] ?? "";

const slugOf = (entityId: string): string => entityId.split(".")[1] ?? "";

const normalize = (value: string): string =>
	value
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");

const tokensOf = (value: string): string[] =>
	normalize(value)
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

const textOf = (value: unknown): string | undefined =>
	typeof value === "string" && value.trim() ? value.trim() : undefined;

const friendlyNameOf = (entity: HassEntity | undefined): string => {
	const raw = entity?.attributes?.friendly_name;
	return typeof raw === "string" ? raw.trim() : "";
};

const deviceClassOf = (entity: HassEntity | undefined): string => {
	const raw = entity?.attributes?.device_class;
	return typeof raw === "string" ? raw : "";
};

/** Trailing words that name one reading of a device, not the device. */
const NAME_ROLE_WORDS = [
	"alarm volume",
	"do not disturb",
	"signal strength",
	"wi fi network",
	"timers",
	"timer",
	"alarms",
	"alarm",
	"reboot",
	"device",
	"update",
	"uptime",
	"locked",
	"lock",
	"verrouillage",
	"verrou",
	"temperature",
	"temp",
	"thermostat",
	"humidity",
	"humidite",
	"battery",
	"batterie",
	"voltage",
	"current",
	"courant",
	"power",
	"puissance",
	"energy",
	"energie",
	"status",
	"statut",
	"state",
	"etat",
	"door",
	"porte",
	"opening",
	"ouverture",
	"contact",
	"signal",
	"ssid",
	"firmware",
	"wifi",
	"rssi",
	"mode",
	"sensor",
	"capteur",
];

/** `"Cuisine Alarm Volume"` → `"Cuisine"`; a role word alone never survives. */
function cleanDeviceName(raw: string): string {
	let label = raw.trim();
	for (let pass = 0; pass < 4; pass += 1) {
		const lower = normalize(label);
		const word = NAME_ROLE_WORDS.find(
			(candidate) => lower === candidate || lower.endsWith(` ${candidate}`),
		);
		if (!word) break;
		if (lower === word) return "";
		label = label
			.slice(0, label.length - word.length)
			.replace(/[\s·\-–|:,]+$/, "")
			.trim();
	}
	return label;
}

const prettifySlug = (slug: string): string => {
	const words = tokensOf(slug);
	if (words.length === 0) return slug;
	return words
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
};

/** A human name for a device, derived from its anchor entity when it has none. */
function humanNameFor(
	entityId: string,
	liveEntities: Record<string, HassEntity>,
): string {
	const cleaned = cleanDeviceName(friendlyNameOf(liveEntities[entityId]));
	if (cleaned) return cleaned;
	return prettifySlug(deviceKeyOf(entityId) || slugOf(entityId));
}

const countLabel = (count: number): string =>
	count === 1 ? "1 entité" : `${count} entités`;

/** Roles Google Home derives from a smart display's own name. */
const HUB_SUFFIXES = [
	"_timers",
	"_alarms",
	"_alarm_volume",
	"_do_not_disturb",
	"_reboot",
];

/** Whether one entity is a function of a smart display. */
export function isSmartDisplayEntity(entityId: string): boolean {
	const slug = normalize(slugOf(entityId));
	return HUB_SUFFIXES.some((suffix) => slug.endsWith(suffix));
}

/** A diagnostic reading of its own device: its IP, its MAC, its firmware. */
const DIAGNOSTIC_SENSOR = /_(?:device|ip|ip_address|mac|ssid|firmware|uptime)$/;

export function isDiagnosticEntity(entityId: string): boolean {
	return (
		domainOf(entityId) === "sensor" &&
		DIAGNOSTIC_SENSOR.test(normalize(slugOf(entityId)))
	);
}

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

const FREEZER = /freezer|congel/;

const hasToken = (entityId: string, tokens: readonly string[]): boolean =>
	tokensOf(slugOf(entityId)).some((token) => tokens.includes(token));

const belongsTo = (candidateSlug: string, ownerSlug: string): boolean =>
	Boolean(ownerSlug) &&
	(candidateSlug === ownerSlug || candidateSlug.startsWith(`${ownerSlug}_`));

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

/** A lone device worth its own row, even with a single entity. */
const STANDALONE_DOMAINS = new Set([
	"alarm_control_panel",
	"camera",
	"climate",
	"cover",
	"fan",
	"lock",
	"media_player",
	"vacuum",
	"water_heater",
]);

/** Words a device name shares with every other one, so they identify none. */
const GENERIC_DEVICE_TOKENS = new Set([
	"google",
	"google_home",
	"home",
	"cast",
	"hub",
	"media",
	"player",
	"speaker",
	"display",
	"nest",
	"nesthub",
	"chromecast",
	"device",
	"tv",
	"audio",
	"group",
	"default",
	"appareil",
]);

/** `nesthub_1` and `nesthub_2` are two displays, never one. */
const TRAILING_NUMBER = /(?:^|_)(\d+)$/;

function conflictingNumbers(left: string, right: string): boolean {
	const leftNumber = TRAILING_NUMBER.exec(left)?.[1];
	const rightNumber = TRAILING_NUMBER.exec(right)?.[1];
	return (
		leftNumber !== undefined &&
		rightNumber !== undefined &&
		leftNumber !== rightNumber
	);
}

/**
 * One name is a clear match for the other when every word of the shorter one
 * appears in the longer one, and at least one of those words is distinctive:
 * `google_nest_hub_cuisine` matches `cuisine`, `nesthub_1` never matches
 * `nesthub_2`, and `hub` alone matches nothing.
 */
function clearlyMatches(left: string, right: string): boolean {
	const leftTokens = tokensOf(left);
	const rightTokens = tokensOf(right);
	if (leftTokens.length === 0 || rightTokens.length === 0) return false;
	const [shorter, longer] =
		leftTokens.length <= rightTokens.length
			? [leftTokens, rightTokens]
			: [rightTokens, leftTokens];
	if (!shorter.every((token) => longer.includes(token))) return false;
	if (conflictingNumbers(leftTokens.join("_"), rightTokens.join("_"))) {
		return false;
	}
	return shorter.some(
		(token) => token.length >= 3 && !GENERIC_DEVICE_TOKENS.has(token),
	);
}

/** How a merged device picks the name a user recognises: the room wins. */
function preferredName(hub: DeviceGroup, cast: DeviceGroup): string {
	const options = [hub.name, cast.name].filter(Boolean);
	if (options.length === 0) return hub.id;
	const rank = (name: string): number => {
		if (roomKeyForLabel(name)) return 0;
		const lower = normalize(name);
		const own = [hub.manufacturer, hub.model, cast.manufacturer, cast.model]
			.map((part) => (part ? normalize(part) : ""))
			.filter(Boolean);
		return own.some((part) => lower.includes(part)) ? 2 : 1;
	};
	return [...options].sort(
		(a, b) => rank(a) - rank(b) || a.length - b.length,
	)[0];
}

const mediaEntityOf = (group: DeviceGroup): string | undefined =>
	group.entityIds.find((id) => domainOf(id) === "media_player");

/** The display's own key: the name Google Home derives its readings from. */
function hubStemOf(group: DeviceGroup): string {
	const source =
		group.entityIds.find((id) => isSmartDisplayEntity(id)) ??
		mediaEntityOf(group) ??
		group.entityIds[0] ??
		"";
	return normalize(hubDeviceKeyOf(source));
}

/** The player's own key, so a display and its cast target pair up. */
function mediaStemOf(group: DeviceGroup): string {
	const source = mediaEntityOf(group) ?? group.entityIds[0] ?? "";
	return normalize(hubDeviceKeyOf(source) || deviceKeyOf(source));
}

function mergeGroups(hub: DeviceGroup, cast: DeviceGroup): DeviceGroup {
	const merged: DeviceGroup = {
		id: hub.id,
		name: preferredName(hub, cast),
		entityIds: [...new Set([...hub.entityIds, ...cast.entityIds])].sort(),
	};
	const manufacturer = hub.manufacturer ?? cast.manufacturer;
	const model = hub.model ?? cast.model;
	const areaId = hub.areaId ?? cast.areaId;
	if (manufacturer) merged.manufacturer = manufacturer;
	if (model) merged.model = model;
	if (areaId) merged.areaId = areaId;
	return merged;
}

/** How strongly a Cast group can stand for the same hardware as a hub group. */
function castMatchScore(
	hub: DeviceGroup,
	cast: DeviceGroup,
	hubGroups: readonly DeviceGroup[],
	castGroups: readonly DeviceGroup[],
): number {
	const hubStem = hubStemOf(hub);
	const castStem = mediaStemOf(cast);
	const bothPlaced = Boolean(hub.areaId) && Boolean(cast.areaId);
	const sameArea = bothPlaced && hub.areaId === cast.areaId;

	// a) One display and one player in the same room: the pair is the device.
	if (sameArea) {
		const hubsInArea = hubGroups.filter(
			(group) => group.areaId === hub.areaId,
		).length;
		const castsInArea = castGroups.filter(
			(group) => group.areaId === cast.areaId,
		).length;
		if (hubsInArea === 1 && castsInArea === 1) return 4;
	}

	// b) The same stem is the same hardware, in either integration.
	if (hubStem && hubStem === castStem) return 3;

	// c) A name that clearly contains the other's, in one direction only.
	if (bothPlaced && !sameArea) return 0;
	if (clearlyMatches(hubStem, castStem)) return 2;
	if (
		clearlyMatches(hub.name, castStem) ||
		clearlyMatches(hubStem, cast.name)
	) {
		return 1;
	}
	return 0;
}

/**
 * A smart display and its player are one device: Google Home publishes the
 * countdowns, Cast publishes the media player, and the registry files them
 * under two ids. Two displays of the same room stay apart.
 */
function mergeHubGroups(
	groups: DeviceGroup[],
	registryEntities: readonly HaRegistryEntity[],
	liveEntities: Record<string, HassEntity>,
): DeviceGroup[] {
	const platformById = new Map<string, string>();
	for (const entity of registryEntities) {
		if (!entity || typeof entity.ei !== "string") continue;
		const platform = textOf(entity.pl);
		if (platform) platformById.set(entity.ei, platform);
	}

	const isHub = (group: DeviceGroup): boolean =>
		group.entityIds.some(
			(id) =>
				isSmartDisplayEntity(id) ||
				platformById.get(id) === "google_home" ||
				isLiveHubSensor(liveEntities[id]),
		);
	const isCast = (group: DeviceGroup): boolean =>
		group.entityIds.some(
			(id) =>
				domainOf(id) === "media_player" || platformById.get(id) === "cast",
		);

	const hubGroups = groups.filter(isHub);
	if (hubGroups.length === 0) return groups;
	const castGroups = groups.filter((group) => !isHub(group) && isCast(group));
	if (castGroups.length === 0) return groups;

	const merged = new Map<string, DeviceGroup>();
	const consumed = new Set<string>();
	for (const hub of hubGroups) {
		const available = castGroups.filter((group) => !consumed.has(group.id));
		if (available.length === 0) break;
		const ranked = available
			.map((cast) => ({
				cast,
				score: castMatchScore(hub, cast, hubGroups, castGroups),
			}))
			.filter((entry) => entry.score > 0)
			.sort(
				(a, b) => b.score - a.score || a.cast.name.localeCompare(b.cast.name),
			);
		const partner = ranked[0]?.cast;
		if (!partner) continue;
		consumed.add(hub.id);
		consumed.add(partner.id);
		merged.set(hub.id, mergeGroups(hub, partner));
	}
	if (consumed.size === 0) return groups;

	const out: DeviceGroup[] = [];
	for (const group of groups) {
		if (!consumed.has(group.id)) {
			out.push(group);
			continue;
		}
		const combined = merged.get(group.id);
		if (combined) out.push(combined);
	}
	return out;
}

const mostVoted = (votes: ReadonlyMap<string, number>): string | undefined =>
	[...votes.entries()].sort(
		(a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
	)[0]?.[0];

/** The entity a device group is named after, when the registry has no name. */
const anchorEntityOf = (entityIds: readonly string[]): string =>
	entityIds.find((id) => /_timers$/.test(normalize(slugOf(id)))) ??
	entityIds.find((id) => /_alarms$/.test(normalize(slugOf(id)))) ??
	entityIds.find((id) => domainOf(id) === "media_player") ??
	entityIds[0] ??
	"";

interface RegistryBucket {
	ids: Set<string>;
	areas: Map<string, number>;
}

function catalogFromRegistry(
	devices: readonly HaDeviceEntry[],
	registryEntities: readonly HaRegistryEntity[],
	liveEntities: Record<string, HassEntity>,
): DeviceGroup[] {
	const deviceById = new Map<string, HaDeviceEntry>();
	for (const device of devices) {
		if (!device || typeof device.id !== "string") continue;
		deviceById.set(device.id, device);
	}

	const buckets = new Map<string, RegistryBucket>();
	for (const entity of registryEntities) {
		if (!entity || typeof entity.ei !== "string") continue;
		// A hidden entity is one the user put away: it is not a card.
		if (entity.hb === true) continue;
		if (!liveEntities[entity.ei]) continue;
		const deviceId = textOf(entity.di);
		if (!deviceId) continue;
		const bucket = buckets.get(deviceId) ?? {
			ids: new Set<string>(),
			areas: new Map<string, number>(),
		};
		bucket.ids.add(entity.ei);
		const areaId = textOf(entity.ai);
		if (areaId) bucket.areas.set(areaId, (bucket.areas.get(areaId) ?? 0) + 1);
		buckets.set(deviceId, bucket);
	}

	const groups: DeviceGroup[] = [];
	for (const [deviceId, bucket] of buckets) {
		const entityIds = [...bucket.ids].sort();
		if (entityIds.length === 0) continue;
		const device = deviceById.get(deviceId);
		const group: DeviceGroup = {
			id: deviceId,
			name:
				textOf(device?.name_by_user) ??
				textOf(device?.name) ??
				humanNameFor(anchorEntityOf(entityIds), liveEntities),
			entityIds,
		};
		const manufacturer = textOf(device?.manufacturer);
		const model = textOf(device?.model);
		const areaId = textOf(device?.area_id) ?? mostVoted(bucket.areas);
		if (manufacturer) group.manufacturer = manufacturer;
		if (model) group.model = model;
		if (areaId) group.areaId = areaId;
		groups.push(group);
	}

	return mergeHubGroups(groups, registryEntities, liveEntities);
}

/** How strongly one entity represents the device it belongs to. */
function anchorScoreFor(entityId: string): number {
	const domain = domainOf(entityId);
	if (domain === "water_heater") return 100;
	if (domain === "camera") return 95;
	if (domain === "alarm_control_panel") return 95;
	if (domain === "climate") return 95;
	if (domain === "media_player") return 90;
	if (domain === "vacuum") return 85;
	if (domain === "lock") return 80;
	if (domain === "light") return 70;
	if (domain === "switch") return 60;
	if (domain === "cover") return 60;
	if (domain === "fan") return 60;
	if (domain === "sensor") return 40;
	if (domain === "binary_sensor") return 30;
	return 10;
}

/**
 * The catalogue a home without a readable registry still deserves: readings
 * that share a device key become one row, and a display keeps its player.
 */
function catalogFromLiveEntities(
	liveEntities: Record<string, HassEntity>,
): DeviceGroup[] {
	const ids = Object.keys(liveEntities).sort();
	if (ids.length === 0) return [];
	const stems = findVehicleStems(Object.values(liveEntities));

	const members = new Map<string, string[]>();
	const anchorOf = new Map<string, string>();
	const anchorScore = new Map<string, number>();
	const put = (key: string, entityId: string, score: number): void => {
		const list = members.get(key) ?? [];
		list.push(entityId);
		members.set(key, list);
		if (score > (anchorScore.get(key) ?? -1)) {
			anchorScore.set(key, score);
			anchorOf.set(key, entityId);
		}
	};

	// 1. A vehicle owns its readings, its lock and its cover.
	const claimed = new Set<string>();
	for (const id of ids) {
		const stem = vehicleStemOf(id, stems);
		if (!stem) continue;
		put(`vehicle:${normalize(stem)}`, id, domainOf(id) === "lock" ? 100 : 10);
		claimed.add(id);
	}

	// 2. A smart display owns the readings Google Home derives from its name.
	for (const id of ids) {
		if (claimed.has(id)) continue;
		if (!isSmartDisplayEntity(id) && !isLiveHubSensor(liveEntities[id])) {
			continue;
		}
		const timers = /_timers$/.test(normalize(slugOf(id)));
		put(`hub:${normalize(hubDeviceKeyOf(id))}`, id, timers ? 100 : 50);
		claimed.add(id);
	}

	// 3. The display's own player joins it; every other player stands alone.
	const hubStems = [...members.keys()]
		.filter((key) => key.startsWith("hub:"))
		.map((key) => key.slice("hub:".length));
	for (const id of ids) {
		if (claimed.has(id) || domainOf(id) !== "media_player") continue;
		const key = normalize(hubDeviceKeyOf(id) || deviceKeyOf(id));
		const hub = hubStems.find(
			(stem) => stem === key || clearlyMatches(stem, key),
		);
		put(hub ? `hub:${hub}` : `media:${key}`, id, hub ? 60 : 100);
		claimed.add(id);
	}

	// 4. A cold appliance owns its probe, its door and its mode switch.
	const applianceIds = ids.filter(
		(id) => !claimed.has(id) && hasToken(id, APPLIANCE_TOKENS),
	);
	const applianceStems = [...new Set(applianceIds.map(deviceKeyOf))].sort(
		(a, b) => a.length - b.length || a.localeCompare(b),
	);
	for (const id of applianceIds) {
		const slug = normalize(slugOf(id));
		const stem = longestOwner(slug, applianceStems) ?? deviceKeyOf(id);
		const probe = /temp|thermo|probe|sonde/.test(slug);
		put(`appliance:${stem}`, id, probe ? 100 : 40);
		claimed.add(id);
	}

	// 5. A charging station owns every reading its integration derives.
	for (const id of ids) {
		if (claimed.has(id) || !hasToken(id, EVSE_TOKENS)) continue;
		put(`evse:${normalize(evseDeviceKeyOf(id))}`, id, 50);
		claimed.add(id);
	}

	// 6. Everything else clusters on its own device key.
	for (const id of ids) {
		if (claimed.has(id)) continue;
		put(`device:${deviceKeyOf(id)}`, id, anchorScoreFor(id));
		claimed.add(id);
	}

	const groups: DeviceGroup[] = [];
	for (const [key, entityIds] of members) {
		const anchor = anchorOf.get(key) ?? entityIds[0] ?? "";
		if (!anchor) continue;
		// A display, a station or a cold appliance is one device even when the
		// store exposes a single reading of it; a lone house sensor is not.
		const standalone =
			key.startsWith("hub:") ||
			key.startsWith("evse:") ||
			key.startsWith("appliance:") ||
			STANDALONE_DOMAINS.has(domainOf(anchor));
		if (entityIds.length < 2 && !standalone) continue;
		groups.push({
			id: `${key}:${normalize(anchor)}`,
			name: humanNameFor(anchor, liveEntities),
			entityIds: [...entityIds].sort(),
		});
	}
	return groups;
}

export function buildDeviceCatalog(
	devices: readonly HaDeviceEntry[],
	registryEntities: readonly HaRegistryEntity[],
	liveEntities: Record<string, HassEntity>,
): DeviceGroup[] {
	const live = liveEntities ?? EMPTY_ENTITIES;
	const fromRegistry =
		devices.length > 0 && registryEntities.length > 0
			? catalogFromRegistry(devices, registryEntities, live)
			: [];
	// A registry that shares no device with the live store (restricted
	// permission, every entity hidden) must not empty the picker.
	const groups =
		fromRegistry.length > 0 ? fromRegistry : catalogFromLiveEntities(live);
	return groups
		.filter((group) => group.entityIds.length > 0)
		.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const subtitleForGroup = (group: DeviceGroup): string =>
	[group.manufacturer, group.model, countLabel(group.entityIds.length)]
		.filter(Boolean)
		.join(" • ");

type DomainSelector = string | string[] | undefined;

const domainsOf = (selector: DomainSelector): string[] => {
	if (!selector) return [];
	if (typeof selector === "string") return [selector];
	return selector.filter(Boolean);
};

const matchesDomains = (
	entityId: string,
	domains: readonly string[],
): boolean =>
	domains.length === 0 ||
	domains.includes("*") ||
	domains.includes(domainOf(entityId));

/** Whether a group owns a player or a countdown: the face of a display card. */
const isSmartDisplayGroup = (group: DeviceGroup): boolean =>
	group.entityIds.some(
		(id) =>
			domainOf(id) === "media_player" ||
			/_(?:timers|alarms)$/.test(normalize(slugOf(id))),
	);

const mentionsAny = (
	text: string | undefined,
	tokens: readonly string[],
): boolean => tokensOf(text ?? "").some((token) => tokens.includes(token));

/** Words a vehicle integration puts in its own device name. */
const VEHICLE_TOKENS = [
	"car",
	"cars",
	"voiture",
	"vehicle",
	"vehicule",
	"tesla",
	"leaf",
	"zoe",
];

/**
 * Whether a device can be built into one card type at all. A multi-domain card
 * lists several domains, so the domain alone would offer a smart display as an
 * "appliance", or a room sensor as a charging station: the device has to look
 * like that kind of hardware.
 */
function matchesCardGroup(type: string, group: DeviceGroup): boolean {
	const has = (predicate: (entityId: string) => boolean): boolean =>
		group.entityIds.some(predicate);
	switch (type) {
		case "nest_hub":
			return isSmartDisplayGroup(group);
		case "fridge":
			return (
				has((id) => hasToken(id, APPLIANCE_TOKENS)) ||
				mentionsAny(group.name, APPLIANCE_TOKENS) ||
				mentionsAny(group.model, APPLIANCE_TOKENS)
			);
		case "ev_charger":
			return (
				has((id) => hasToken(id, EVSE_TOKENS)) ||
				mentionsAny(group.name, EVSE_TOKENS) ||
				mentionsAny(group.model, EVSE_TOKENS)
			);
		case "car":
			return (
				has(
					(id) =>
						domainOf(id) === "lock" && /_lock$/.test(normalize(slugOf(id))),
				) ||
				(has((id) => domainOf(id) === "climate") &&
					has(
						(id) =>
							domainOf(id) === "sensor" &&
							/battery|batterie|soc/.test(normalize(slugOf(id))),
					)) ||
				mentionsAny(group.name, VEHICLE_TOKENS) ||
				mentionsAny(group.model, VEHICLE_TOKENS)
			);
		case "water_heater":
			return has((id) => domainOf(id) === "water_heater");
		default:
			return true;
	}
}

function pickPrimaryEntity(
	type: string,
	matching: readonly string[],
	group: DeviceGroup,
	liveEntities: Record<string, HassEntity>,
): string | undefined {
	const first = (
		predicate: (entityId: string) => boolean,
	): string | undefined => matching.find(predicate);
	const slug = (id: string): string => normalize(slugOf(id));
	const fallback = (): string | undefined =>
		first(() => true) ?? group.entityIds[0];

	switch (type) {
		case "nest_hub":
			return (
				first((id) => domainOf(id) === "sensor" && /_timers$/.test(slug(id))) ??
				first((id) => domainOf(id) === "media_player") ??
				first((id) => domainOf(id) === "sensor" && /_alarms$/.test(slug(id))) ??
				fallback()
			);
		case "car":
			return (
				first((id) => domainOf(id) === "lock" && /_lock$/.test(slug(id))) ??
				first((id) => domainOf(id) === "lock") ??
				first(
					(id) =>
						domainOf(id) === "sensor" && /battery|batterie|soc/.test(slug(id)),
				) ??
				fallback()
			);
		case "fridge":
			return (
				first(
					(id) =>
						domainOf(id) === "sensor" &&
						!FREEZER.test(slug(id)) &&
						(deviceClassOf(liveEntities[id]) === "temperature" ||
							/temp|thermo/.test(slug(id))),
				) ??
				first((id) => domainOf(id) === "sensor" && !FREEZER.test(slug(id))) ??
				first(
					(id) =>
						domainOf(id) === "binary_sensor" &&
						(deviceClassOf(liveEntities[id]) === "door" ||
							/door|porte|ouverture|contact/.test(slug(id))),
				) ??
				fallback()
			);
		case "ev_charger":
			return (
				first(
					(id) =>
						domainOf(id) === "sensor" && /power|puissance|watt/.test(slug(id)),
				) ??
				first(
					(id) =>
						domainOf(id) === "sensor" &&
						/status|statut|state|description/.test(slug(id)) &&
						!/state_of_charge|soc|session/.test(slug(id)),
				) ??
				fallback()
			);
		case "water_heater":
			return first((id) => domainOf(id) === "water_heater") ?? fallback();
		case "camera":
			return first((id) => domainOf(id) === "camera") ?? fallback();
		case "alarm":
			return (
				first((id) => domainOf(id) === "alarm_control_panel") ?? fallback()
			);
		default:
			return fallback();
	}
}

function relatedIdsFor(
	entry: CardRegistryEntry,
	group: DeviceGroup,
	primaryEntityId: string,
	relatedDomains: readonly string[],
	liveEntities: Record<string, HassEntity>,
): string[] {
	if (relatedDomains.length === 0) return [];
	const pool = group.entityIds.filter(
		(id) =>
			id !== primaryEntityId &&
			matchesDomains(id, relatedDomains) &&
			!isDiagnosticEntity(id),
	);
	if (entry.type === "nest_hub") {
		// The display's partners are the readings Google Home derives from its
		// own name and its player — not every switch of the same room.
		const suggested = suggestedNestHubRelatedIds(
			primaryEntityId,
			pool.map((id) => ({
				entityId: id,
				friendlyName: friendlyNameOf(liveEntities[id]),
			})),
		);
		if (suggested.length > 0) return suggested;
	}
	return pool;
}

export function devicesForCardType(
	entry: CardRegistryEntry,
	catalog: readonly DeviceGroup[],
	liveEntities: Record<string, HassEntity> = EMPTY_ENTITIES,
): DeviceCandidate[] {
	const live = liveEntities ?? EMPTY_ENTITIES;
	const domains = domainsOf(entry.domain);
	const relatedDomains = domainsOf(entry.relatedDomain);
	const candidates: DeviceCandidate[] = [];

	for (const group of catalog) {
		if (group.entityIds.length === 0) continue;
		// A room sensor is never offered as a display, nor a lamp as a fridge.
		if (!matchesCardGroup(entry.type, group)) continue;
		const matching = group.entityIds.filter((id) =>
			matchesDomains(id, domains),
		);
		if (matching.length === 0) continue;
		const primaryEntityId = pickPrimaryEntity(
			entry.type,
			matching,
			group,
			live,
		);
		if (!primaryEntityId) continue;
		candidates.push({
			deviceId: group.id,
			name: group.name,
			subtitle: subtitleForGroup(group),
			primaryEntityId,
			relatedEntityIds: relatedIdsFor(
				entry,
				group,
				primaryEntityId,
				relatedDomains,
				live,
			),
			entityIds: group.entityIds,
		});
	}

	return candidates.sort(
		(a, b) =>
			a.name.localeCompare(b.name) || a.deviceId.localeCompare(b.deviceId),
	);
}

/**
 * What adding one device to a section should add: the entities the resolver
 * turns into composite cards (a display's countdowns and player, a fridge's
 * probe and door), never the junk names or the device's own IP sensor.
 */
export function usefulEntityIdsForSection(
	group: DeviceGroup,
	liveEntities: Record<string, HassEntity> = EMPTY_ENTITIES,
): string[] {
	const live = liveEntities ?? EMPTY_ENTITIES;
	return group.entityIds.filter((id) => {
		const entity = live[id];
		if (!entity) return false;
		if (isDiagnosticEntity(id)) return false;
		if (isSmartDisplayEntity(id) || isLiveHubSensor(entity)) return true;
		if (domainOf(id) === "media_player") return true;
		return isRoomTile(entity);
	});
}

/** Narrows the live store to the entities a picker already lists. */
export function liveEntitySubset(
	entityIds: readonly string[],
	entities: Record<string, HassEntity>,
): Record<string, HassEntity> {
	const subset: Record<string, HassEntity> = {};
	if (!entities) return subset;
	for (const id of entityIds) {
		const entity = entities[id];
		if (entity) subset[id] = entity;
	}
	return subset;
}

interface AreaPick {
	areaId: string;
	name: string;
	entityIds: readonly string[];
	roomKey?: string;
}

const isRoomCandidate = (
	entityId: string,
	entity: HassEntity | undefined,
): boolean => {
	if (!entity) return false;
	if (isDiagnosticEntity(entityId)) return false;
	if (isSmartDisplayEntity(entityId) || isLiveHubSensor(entity)) return true;
	return isRoomTile(entity);
};

function areaCandidate(
	pick: AreaPick,
	liveEntities: Record<string, HassEntity>,
	vehicleCells: ReturnType<typeof vehicleRoomCells>,
): AreaCandidate | undefined {
	const entityIds = [
		...new Set(
			pick.entityIds.filter((id) => isRoomCandidate(id, liveEntities[id])),
		),
	];
	if (entityIds.length === 0) return undefined;

	const specs = [
		...resolveRoomCells(pick.roomKey, entityIds, liveEntities),
		...vehicleCells
			.filter((cell) => cell.roomKey === pick.roomKey)
			.map((cell) => cell.spec),
	];
	const heating: HeatingLink = pick.roomKey
		? heatingLinkFor(liveEntities, pick.roomKey)
		: {};

	// A section is summarised by its first composite cell when it has one, so
	// a display section opens on its countdown rather than on a reboot button.
	const composite = specs.find(
		(spec) => spec.kind !== "domain" && spec.kind !== "shortcut",
	);
	const candidate: AreaCandidate = {
		areaId: pick.areaId,
		name: pick.name,
		subtitle: countLabel(entityIds.length),
		entityId: composite?.entityId ?? specs[0]?.entityId ?? entityIds[0],
		entityIds,
	};
	if (pick.roomKey) candidate.roomKey = pick.roomKey;
	const cellSpecs = toCellSpecRecord(specs);
	if (cellSpecs) candidate.cellSpecs = cellSpecs;
	if (heating.statusEntityId) candidate.statusEntityId = heating.statusEntityId;
	if (heating.targetEntityId) candidate.targetEntityId = heating.targetEntityId;
	return candidate;
}

/**
 * The rooms a picker offers: Home Assistant's own areas when the registry is
 * readable, the rooms inferred from the entity names otherwise. A room without
 * a single drawable entity is not offered at all.
 */
export function areasForRoomPicker(
	areas: readonly HaAreaEntry[],
	devices: readonly HaDeviceEntry[],
	registryEntities: readonly HaRegistryEntity[],
	liveEntities: Record<string, HassEntity>,
): AreaCandidate[] {
	const live = liveEntities ?? EMPTY_ENTITIES;
	const vehicleCells = vehicleRoomCells(live);

	if (areas.length > 0 && registryEntities.length > 0) {
		const deviceById = new Map<string, HaDeviceEntry>();
		for (const device of devices) {
			if (!device || typeof device.id !== "string") continue;
			deviceById.set(device.id, device);
		}
		const byArea = new Map<string, string[]>();
		for (const entity of registryEntities) {
			if (!entity || typeof entity.ei !== "string") continue;
			if (entity.hb === true) continue;
			if (!live[entity.ei]) continue;
			// An entity's own area wins; otherwise the device's room hosts it.
			const deviceId = textOf(entity.di);
			const device = deviceId ? deviceById.get(deviceId) : undefined;
			const areaId = textOf(entity.ai) ?? textOf(device?.area_id);
			if (!areaId) continue;
			const list = byArea.get(areaId) ?? [];
			list.push(entity.ei);
			byArea.set(areaId, list);
		}

		const candidates: AreaCandidate[] = [];
		for (const area of areas) {
			if (!area || typeof area.area_id !== "string") continue;
			const name = textOf(area.name) ?? area.area_id;
			const candidate = areaCandidate(
				{
					areaId: area.area_id,
					name,
					entityIds: [...(byArea.get(area.area_id) ?? [])].sort(),
					roomKey: roomKeyForLabel(`${name} ${area.area_id}`) ?? undefined,
				},
				live,
				vehicleCells,
			);
			if (candidate) candidates.push(candidate);
		}
		// An area registry nobody maps entities to (areas exist, no entity says
		// which) must not leave the picker empty: the names still name rooms.
		if (candidates.length > 0) {
			return candidates.sort((a, b) => a.name.localeCompare(b.name));
		}
	}

	const candidates: AreaCandidate[] = [];
	for (const room of groupByRoom(live)) {
		const candidate = areaCandidate(
			{
				areaId: room.key,
				name: room.name,
				entityIds: room.entityIds,
				roomKey: room.key,
			},
			live,
			vehicleCells,
		);
		if (candidate) candidates.push(candidate);
	}

	// A garage whose only entity is the car has no room of its own yet.
	const covered = new Set(candidates.map((candidate) => candidate.roomKey));
	for (const cell of vehicleCells) {
		if (covered.has(cell.roomKey)) continue;
		covered.add(cell.roomKey);
		const candidate = areaCandidate(
			{
				areaId: cell.roomKey,
				name: roomNameForKey(cell.roomKey) ?? cell.roomKey,
				entityIds: [
					cell.spec.entityId,
					...(cell.spec.secondaryEntityIds ?? []),
				],
				roomKey: cell.roomKey,
			},
			live,
			vehicleCells,
		);
		if (candidate) candidates.push(candidate);
	}
	return candidates;
}
