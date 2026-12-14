import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import {
	type CardRegistryEntry,
	getCardRegistryEntry,
} from "@/lib/cardRegistry";
import {
	areasForRoomPicker,
	buildDeviceCatalog,
	devicesForCardType,
	type HaDeviceEntry,
	type HaRegistryEntity,
	isDiagnosticEntity,
	liveEntitySubset,
	usefulEntityIdsForSection,
} from "@/lib/deviceRegistry";

const live = (
	entityId: string,
	name: string,
	attributes: Record<string, unknown> = {},
	state = "on",
): HassEntity =>
	({
		entity_id: entityId,
		state,
		attributes: { friendly_name: name, ...attributes },
		last_changed: "",
		last_updated: "",
		context: { id: "", user_id: null, parent_id: null },
	}) as unknown as HassEntity;

const storeOf = (...entities: HassEntity[]): Record<string, HassEntity> =>
	Object.fromEntries(entities.map((entity) => [entity.entity_id, entity]));

const entryFor = (type: string): CardRegistryEntry => {
	const entry = getCardRegistryEntry(type);
	if (!entry) throw new Error(`missing registry entry: ${type}`);
	return entry;
};

/** One kitchen: a Google Home display, its Cast player, a fridge. */
const kitchenEntities = storeOf(
	live("sensor.cuisine_timers", "Cuisine Timers", {
		next_timer_status: "none",
	}),
	live("sensor.cuisine_alarms", "Cuisine Alarms", {
		next_alarm_status: "set",
	}),
	live("number.cuisine_alarm_volume", "Cuisine Alarm Volume", {}, "35"),
	live("switch.cuisine_do_not_disturb", "Cuisine Do Not Disturb", {}, "off"),
	live("button.cuisine_reboot", "Cuisine Reboot", {}, "unknown"),
	live("sensor.cuisine_device", "Cuisine Device", {}, "192.168.1.24"),
	live("media_player.cuisine", "Cuisine", {}, "idle"),
	live(
		"sensor.cuisine_fridge_temperature",
		"Cuisine Fridge Temperature",
		{ device_class: "temperature" },
		"4",
	),
	live(
		"sensor.cuisine_fridge_freezer_temperature",
		"Cuisine Fridge Freezer Temperature",
		{ device_class: "temperature" },
		"-18",
	),
	live("binary_sensor.cuisine_fridge_door", "Cuisine Fridge Door", {
		device_class: "door",
	}),
	live("schedule.planning_cuisine", "Planning cuisine"),
	live("sensor.cuisine_temperature", "Température cuisine", {
		device_class: "temperature",
	}),
);

const kitchenDevices: HaDeviceEntry[] = [
	{
		id: "dev-hub",
		name: "Google Nest Hub",
		manufacturer: "Google",
		model: "Google Nest Hub",
		area_id: "cuisine",
	},
	{
		id: "dev-cast",
		name: "Cuisine",
		manufacturer: "Google",
		model: "Chromecast",
		area_id: "cuisine",
	},
	{
		id: "dev-fridge",
		name: "Frigo",
		manufacturer: "Samsung",
		model: "Family Hub",
		area_id: "cuisine",
	},
	{ id: "dev-climate", name: "Thermostat cuisine", area_id: "cuisine" },
];

const kitchenRegistry: HaRegistryEntity[] = [
	{
		ei: "sensor.cuisine_timers",
		di: "dev-hub",
		pl: "google_home",
		ai: "cuisine",
	},
	{
		ei: "sensor.cuisine_alarms",
		di: "dev-hub",
		pl: "google_home",
		ai: "cuisine",
	},
	{ ei: "number.cuisine_alarm_volume", di: "dev-hub", pl: "google_home" },
	{ ei: "switch.cuisine_do_not_disturb", di: "dev-hub", pl: "google_home" },
	{ ei: "button.cuisine_reboot", di: "dev-hub", pl: "google_home" },
	{ ei: "sensor.cuisine_device", di: "dev-hub", pl: "google_home" },
	{ ei: "media_player.cuisine", di: "dev-cast", pl: "cast", ai: "cuisine" },
	{
		ei: "sensor.cuisine_fridge_temperature",
		di: "dev-fridge",
		pl: "smartthings",
		ai: "cuisine",
	},
	{
		ei: "sensor.cuisine_fridge_freezer_temperature",
		di: "dev-fridge",
		pl: "smartthings",
	},
	{ ei: "binary_sensor.cuisine_fridge_door", di: "dev-fridge" },
	// Hidden by the user, and an entity the live store does not expose: neither
	// may become a row.
	{ ei: "sensor.cuisine_humidity", di: "dev-hub", hb: true },
	{ ei: "sensor.cuisine_missing", di: "dev-hub" },
];

const kitchenAreas = [
	{ area_id: "cuisine", name: "Cuisine" },
	{ area_id: "garage", name: "Garage" },
];

const catalogOfKitchen = () =>
	buildDeviceCatalog(kitchenDevices, kitchenRegistry, kitchenEntities);

const groupNamed = (name: string) => {
	const group = catalogOfKitchen().find((candidate) => candidate.name === name);
	if (!group) throw new Error(`no device group named ${name}`);
	return group;
};

describe("buildDeviceCatalog from the registry", () => {
	it("groups the live entities of one device and drops hidden or missing ones", () => {
		const fridge = catalogOfKitchen().find(
			(group) => group.id === "dev-fridge",
		);

		expect(fridge?.entityIds).toEqual([
			"binary_sensor.cuisine_fridge_door",
			"sensor.cuisine_fridge_freezer_temperature",
			"sensor.cuisine_fridge_temperature",
		]);
		expect(fridge?.name).toBe("Frigo");
		expect(fridge?.manufacturer).toBe("Samsung");
		expect(fridge?.model).toBe("Family Hub");
		expect(fridge?.areaId).toBe("cuisine");
	});

	it("merges the Google Home display and its Cast player into one device", () => {
		const display = catalogOfKitchen().find((group) => group.id === "dev-hub");

		expect(display?.entityIds).toContain("media_player.cuisine");
		expect(display?.entityIds).toEqual(
			expect.arrayContaining([
				"button.cuisine_reboot",
				"media_player.cuisine",
				"number.cuisine_alarm_volume",
				"sensor.cuisine_alarms",
				"sensor.cuisine_timers",
				"switch.cuisine_do_not_disturb",
			]),
		);
		// The Cast device is folded into the display, never a second row.
		expect(catalogOfKitchen().some((group) => group.id === "dev-cast")).toBe(
			false,
		);
		// The room names the merged display, not its own model.
		expect(display?.name).toBe("Cuisine");
	});

	it("never merges two displays of different rooms", () => {
		const devices: HaDeviceEntry[] = [
			...kitchenDevices,
			{ id: "dev-salon-hub", name: "Nest Hub Salon", area_id: "salon" },
			{ id: "dev-salon-cast", name: "Salon", area_id: "salon" },
		];
		const entities = storeOf(
			...Object.values(kitchenEntities),
			live("sensor.salon_timers", "Salon Timers", {
				next_timer_status: "none",
			}),
			live("media_player.salon", "Salon", {}, "idle"),
		);
		const registry: HaRegistryEntity[] = [
			...kitchenRegistry,
			{ ei: "sensor.salon_timers", di: "dev-salon-hub", pl: "google_home" },
			{ ei: "media_player.salon", di: "dev-salon-cast", pl: "cast" },
		];

		const groups = buildDeviceCatalog(devices, registry, entities);
		const cuisine = groups.find((group) => group.id === "dev-hub");
		const salon = groups.find((group) => group.id === "dev-salon-hub");

		expect(cuisine?.entityIds).not.toContain("media_player.salon");
		expect(salon?.entityIds).toContain("media_player.salon");
		expect(salon?.entityIds).not.toContain("media_player.cuisine");
	});

	it("keeps numbered displays apart and pairs each with its own player", () => {
		const devices: HaDeviceEntry[] = [
			{ id: "hub-1", name: "Nest Hub", area_id: "salon" },
			{ id: "hub-2", name: "Nest Hub", area_id: "salon" },
			{ id: "cast-2", name: "Nest Hub 2", area_id: "salon" },
		];
		const entities = storeOf(
			live("sensor.nesthub_1_timers", "Nesthub 1 Timers", {
				next_timer_status: "none",
			}),
			live("sensor.nesthub_2_timers", "Nesthub 2 Timers", {
				next_timer_status: "none",
			}),
			live("media_player.nesthub_2", "Nesthub 2", {}, "idle"),
		);
		const registry: HaRegistryEntity[] = [
			{ ei: "sensor.nesthub_1_timers", di: "hub-1", pl: "google_home" },
			{ ei: "sensor.nesthub_2_timers", di: "hub-2", pl: "google_home" },
			{ ei: "media_player.nesthub_2", di: "cast-2", pl: "cast" },
		];

		const groups = buildDeviceCatalog(devices, registry, entities);
		const first = groups.find((group) => group.id === "hub-1");
		const second = groups.find((group) => group.id === "hub-2");

		expect(first?.entityIds).toEqual(["sensor.nesthub_1_timers"]);
		expect(second?.entityIds).toEqual([
			"media_player.nesthub_2",
			"sensor.nesthub_2_timers",
		]);
	});

	it("falls back to the live store when the registry is unreadable", () => {
		const groups = buildDeviceCatalog([], [], kitchenEntities);

		const display = groups.find((group) => group.name === "Cuisine");
		expect(display?.entityIds).toEqual(
			expect.arrayContaining([
				"media_player.cuisine",
				"sensor.cuisine_alarms",
				"sensor.cuisine_timers",
			]),
		);
		// The IP sensor is not a device of its own, and a lone house sensor is
		// not a device at all.
		expect(groups.some((group) => group.name.includes("Device"))).toBe(false);
		expect(groups.some((group) => group.name.includes("Température"))).toBe(
			false,
		);
	});
});

describe("buildDeviceCatalog without a registry", () => {
	const store = storeOf(
		live("lock.car_lock", "Car Lock", {}, "locked"),
		live("sensor.car_battery", "Car Battery", {}, "72"),
		live("sensor.car_range", "Car Range", {}, "310"),
		live("cover.car_trunk", "Car Trunk", {}, "closed"),
		live("climate.car_climate", "Car Climate", {}, "off"),
		live("sensor.ballon_ecs_temperature", "Ballon ECS Temperature", {
			device_class: "temperature",
		}),
		live("water_heater.ballon_ecs", "Ballon ECS", {}, "eco"),
		live("sensor.wallbox_garage_power", "Wallbox Garage Power", {
			device_class: "power",
		}),
		live(
			"sensor.wallbox_garage_status",
			"Wallbox Garage Status",
			{},
			"charging",
		),
	);

	it("groups a vehicle behind its lock", () => {
		const vehicle = buildDeviceCatalog([], [], store).find((group) =>
			group.entityIds.includes("lock.car_lock"),
		);

		expect(vehicle?.entityIds).toEqual(
			expect.arrayContaining([
				"climate.car_climate",
				"cover.car_trunk",
				"lock.car_lock",
				"sensor.car_battery",
				"sensor.car_range",
			]),
		);
		expect(vehicle?.name).toBe("Car");
	});

	it("groups a boiler with its probe and a station with its readings", () => {
		const groups = buildDeviceCatalog([], [], store);
		const boiler = groups.find((group) =>
			group.entityIds.includes("water_heater.ballon_ecs"),
		);
		const station = groups.find((group) =>
			group.entityIds.includes("sensor.wallbox_garage_power"),
		);

		expect(boiler?.entityIds).toContain("sensor.ballon_ecs_temperature");
		expect(station?.entityIds).toContain("sensor.wallbox_garage_status");
	});
});

describe("devicesForCardType", () => {
	it("offers the smart display with its timers as the face", () => {
		const candidates = devicesForCardType(
			entryFor("nest_hub"),
			catalogOfKitchen(),
			kitchenEntities,
		);

		expect(candidates.map((candidate) => candidate.name)).toEqual(["Cuisine"]);
		expect(candidates[0].primaryEntityId).toBe("sensor.cuisine_timers");
		expect([...candidates[0].relatedEntityIds].sort()).toEqual([
			"button.cuisine_reboot",
			"media_player.cuisine",
			"number.cuisine_alarm_volume",
			"sensor.cuisine_alarms",
			"switch.cuisine_do_not_disturb",
		]);
		// The display's own IP sensor is never a partner of its card.
		expect(candidates[0].relatedEntityIds).not.toContain(
			"sensor.cuisine_device",
		);
	});

	it("never offers a temperature-only room sensor as a display", () => {
		const entities = storeOf(
			live("sensor.living_temperature", "Living Temperature", {
				device_class: "temperature",
			}),
			live("sensor.living_humidity", "Living Humidity", {
				device_class: "humidity",
			}),
		);
		const catalog = buildDeviceCatalog(
			[{ id: "dev-living", name: "Living sensors", area_id: "salon" }],
			[
				{ ei: "sensor.living_temperature", di: "dev-living" },
				{ ei: "sensor.living_humidity", di: "dev-living" },
			],
			entities,
		);

		expect(devicesForCardType(entryFor("nest_hub"), catalog, entities)).toEqual(
			[],
		);
	});

	it("picks the car lock, then its battery, as the face of a vehicle card", () => {
		const entities = storeOf(
			live("lock.car_lock", "Car Lock", {}, "locked"),
			live("sensor.car_battery", "Car Battery", {}, "72"),
			live("sensor.car_range", "Car Range", {}, "310"),
		);
		const catalog = buildDeviceCatalog(
			[{ id: "dev-car", name: "Car", manufacturer: "Tesla" }],
			[
				{ ei: "lock.car_lock", di: "dev-car" },
				{ ei: "sensor.car_battery", di: "dev-car" },
				{ ei: "sensor.car_range", di: "dev-car" },
			],
			entities,
		);
		const candidates = devicesForCardType(entryFor("car"), catalog, entities);

		expect(candidates[0].primaryEntityId).toBe("lock.car_lock");
		expect(candidates[0].subtitle).toBe("Tesla • 3 entités");
	});

	it("prefers the fridge probe over the freezer one", () => {
		const candidates = devicesForCardType(
			entryFor("fridge"),
			catalogOfKitchen(),
			kitchenEntities,
		);

		expect(candidates[0].primaryEntityId).toBe(
			"sensor.cuisine_fridge_temperature",
		);
		expect(candidates[0].relatedEntityIds).toEqual(
			expect.arrayContaining([
				"binary_sensor.cuisine_fridge_door",
				"sensor.cuisine_fridge_freezer_temperature",
			]),
		);
	});

	it("prefers a station's power reading, then its state", () => {
		const entities = storeOf(
			live(
				"sensor.wallbox_garage_status",
				"Wallbox Garage Status",
				{},
				"charging",
			),
			live("sensor.wallbox_garage_power", "Wallbox Garage Power", {
				device_class: "power",
			}),
			live("switch.wallbox_garage_pause", "Wallbox Garage Pause", {}, "off"),
		);
		const catalog = buildDeviceCatalog(
			[{ id: "dev-wallbox", name: "Wallbox garage" }],
			[
				{ ei: "sensor.wallbox_garage_status", di: "dev-wallbox" },
				{ ei: "sensor.wallbox_garage_power", di: "dev-wallbox" },
				{ ei: "switch.wallbox_garage_pause", di: "dev-wallbox" },
			],
			entities,
		);

		expect(
			devicesForCardType(entryFor("ev_charger"), catalog, entities)[0]
				.primaryEntityId,
		).toBe("sensor.wallbox_garage_power");
	});

	it("sorts the rows by name", () => {
		const entities = storeOf(
			live("media_player.salon", "Salon", {}, "idle"),
			live("media_player.bureau", "Bureau", {}, "idle"),
		);
		const catalog = buildDeviceCatalog(
			[
				{ id: "dev-salon", name: "Salon" },
				{ id: "dev-bureau", name: "Bureau" },
			],
			[
				{ ei: "media_player.salon", di: "dev-salon" },
				{ ei: "media_player.bureau", di: "dev-bureau" },
			],
			entities,
		);

		expect(
			devicesForCardType(entryFor("media_player"), catalog, entities).map(
				(candidate) => candidate.name,
			),
		).toEqual(["Bureau", "Salon"]);
	});
});

describe("usefulEntityIdsForSection", () => {
	it("adds a display's countdowns and player, never its IP sensor", () => {
		const ids = usefulEntityIdsForSection(
			groupNamed("Cuisine"),
			kitchenEntities,
		);

		expect(ids).toEqual([
			"button.cuisine_reboot",
			"media_player.cuisine",
			"number.cuisine_alarm_volume",
			"sensor.cuisine_alarms",
			"sensor.cuisine_timers",
			"switch.cuisine_do_not_disturb",
		]);
		expect(ids).not.toContain("sensor.cuisine_device");
	});

	it("adds a fridge's probe and door", () => {
		const ids = usefulEntityIdsForSection(groupNamed("Frigo"), kitchenEntities);

		expect(ids).toEqual([
			"binary_sensor.cuisine_fridge_door",
			"sensor.cuisine_fridge_freezer_temperature",
			"sensor.cuisine_fridge_temperature",
		]);
	});

	it("skips entities the store no longer exposes", () => {
		expect(usefulEntityIdsForSection(groupNamed("Cuisine"), {})).toEqual([]);
	});
});

describe("areasForRoomPicker", () => {
	it("maps Home Assistant areas to the entities they host", () => {
		const candidates = areasForRoomPicker(
			kitchenAreas,
			kitchenDevices,
			kitchenRegistry,
			kitchenEntities,
		);

		expect(candidates.map((candidate) => candidate.name)).toEqual(["Cuisine"]);
		const kitchen = candidates[0];
		expect(kitchen.roomKey).toBe("cuisine");
		expect(kitchen.entityIds).toContain("sensor.cuisine_timers");
		expect(kitchen.entityIds).toContain("media_player.cuisine");
		expect(kitchen.entityIds).not.toContain("sensor.cuisine_device");
		// The display and the fridge become one composite cell each.
		expect(kitchen.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			timersEntityId: "sensor.cuisine_timers",
			mediaPlayerEntityId: "media_player.cuisine",
		});
		expect(kitchen.cellSpecs?.["sensor.cuisine_fridge_temperature"]?.kind).toBe(
			"fridge",
		);
		// The room's own planning and target wire the status line, and the
		// target is always an entity of that room.
		expect(kitchen.statusEntityId).toBe("schedule.planning_cuisine");
		expect(kitchen.entityIds).toContain(kitchen.targetEntityId);
	});

	it("falls back to the rooms inferred from the entity names", () => {
		const entities = storeOf(
			live("light.salon_lamp", "Lampe salon"),
			live("sensor.salon_temperature", "Température salon", {
				device_class: "temperature",
			}),
			live("media_player.cuisine", "Cuisine", {}, "idle"),
			live("sensor.cuisine_timers", "Cuisine Timers", {
				next_timer_status: "none",
			}),
		);

		const candidates = areasForRoomPicker([], [], [], entities);

		// A player belongs to the media section of the house, not to the room
		// whose name it repeats.
		expect(candidates.map((candidate) => candidate.name)).toEqual([
			"Salon",
			"Cuisine",
			"Média",
		]);
		const salon = candidates[0];
		const cuisine = candidates[1];
		const media = candidates[2];
		expect(salon.roomKey).toBe("salon");
		expect(salon.entityIds).toEqual(
			expect.arrayContaining(["light.salon_lamp", "sensor.salon_temperature"]),
		);
		expect(cuisine.cellSpecs?.["sensor.cuisine_timers"]?.kind).toBe("nest_hub");
		// The kitchen display still drives its own player, even though the
		// player itself hangs in the media room.
		expect(
			cuisine.cellSpecs?.["sensor.cuisine_timers"]?.mediaPlayerEntityId,
		).toBe("media_player.cuisine");
		expect(media.entityIds).toEqual(["media_player.cuisine"]);
	});

	it("falls back to the inferred rooms when no entity names an area", () => {
		const entities = storeOf(
			live("light.salon_lamp", "Lampe salon"),
			live("sensor.salon_temperature", "Température salon", {
				device_class: "temperature",
			}),
		);

		// The area registry lists a kitchen, but no entity maps to any area: the
		// device id of that entity is not part of the device registry.
		const candidates = areasForRoomPicker(
			kitchenAreas,
			kitchenDevices,
			[{ ei: "light.salon_lamp", di: "dev-unlinked" }],
			entities,
		);

		expect(candidates.map((candidate) => candidate.name)).toEqual(["Salon"]);
		expect(candidates[0].roomKey).toBe("salon");
	});

	it("offers no room without a single drawable entity", () => {
		const entities = storeOf(
			live("sensor.cuisine_device", "Cuisine Device", {}, "192.168.1.24"),
		);

		expect(
			areasForRoomPicker(kitchenAreas, kitchenDevices, [], entities),
		).toEqual([]);
	});
});

describe("registry helpers", () => {
	it("recognises the diagnostic readings of a device", () => {
		expect(isDiagnosticEntity("sensor.cuisine_device")).toBe(true);
		expect(isDiagnosticEntity("sensor.nest_hub_ip_address")).toBe(true);
		expect(isDiagnosticEntity("sensor.cuisine_temperature")).toBe(false);
		// Only a sensor can be a diagnostic IP reading.
		expect(isDiagnosticEntity("switch.boiler_device")).toBe(false);
	});

	it("narrows the live store to the ids a picker lists", () => {
		const subset = liveEntitySubset(
			["media_player.cuisine", "sensor.gone"],
			kitchenEntities,
		);

		expect(Object.keys(subset)).toEqual(["media_player.cuisine"]);
	});
});
