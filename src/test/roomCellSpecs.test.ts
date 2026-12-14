import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import type { RoomCellSpec } from "@/lib/cardRegistry";
import {
	deviceKeyOf,
	evseDeviceKeyOf,
	isSmartDisplayPrimaryCandidate,
	resolveRoomCells,
	specForStandaloneCard,
	suggestedNestHubRelatedIds,
	toCellSpecRecord,
	vehicleRoomCells,
} from "@/lib/roomCellSpecs";

const entity = (
	entityId: string,
	state = "on",
	attributes: Record<string, unknown> = {},
): HassEntity =>
	({
		entity_id: entityId,
		state,
		attributes: { friendly_name: entityId.split(".")[1], ...attributes },
		last_changed: "2026-12-11T10:00:00Z",
		last_updated: "2026-12-11T10:00:00Z",
		context: { id: "", user_id: null, parent_id: null },
	}) as HassEntity;

const store = (entities: HassEntity[]) =>
	Object.fromEntries(entities.map((item) => [item.entity_id, item]));

const specFor = (specs: RoomCellSpec[], entityId: string) =>
	specs.find((spec) => spec.entityId === entityId);

describe("deviceKeyOf", () => {
	it("drops the trailing role words of one device", () => {
		expect(deviceKeyOf("sensor.ballon_ecs_dhw_storage_temperature")).toBe(
			"ballon_ecs_dhw_storage",
		);
		expect(deviceKeyOf("switch.wallbox_garage_pause_resume")).toBe(
			"wallbox_garage",
		);
	});

	it("keeps a device number, so two fridges stay apart", () => {
		expect(deviceKeyOf("sensor.frigo_2_temperature")).toBe("frigo_2");
		expect(deviceKeyOf("binary_sensor.frigo_2_porte")).toBe("frigo_2");
		expect(deviceKeyOf("sensor.frigo_1_temperature")).toBe("frigo_1");
	});

	it("reads a compartment as one side of the appliance, not a device", () => {
		expect(deviceKeyOf("sensor.refrigerateur_freezer_temp")).toBe(
			"refrigerateur",
		);
		expect(deviceKeyOf("sensor.refrigerateur_fridge_temp")).toBe(
			"refrigerateur",
		);
		expect(deviceKeyOf("binary_sensor.refrigerateur_door_open")).toBe(
			"refrigerateur",
		);
		expect(deviceKeyOf("sensor.congelateur_garage_temp")).toBe(
			"congelateur_garage",
		);
	});
});

describe("evseDeviceKeyOf", () => {
	it("ends a station's name at its serial", () => {
		const stem = "wallbox_pulsar_max_sn_1331158";
		expect(
			evseDeviceKeyOf("sensor.wallbox_pulsar_max_sn_1331158_charging_power"),
		).toBe(stem);
		expect(
			evseDeviceKeyOf(
				"sensor.wallbox_pulsar_max_sn_1331158_status_description",
			),
		).toBe(stem);
		expect(
			evseDeviceKeyOf(
				"number.wallbox_pulsar_max_sn_1331158_maximum_charging_current",
			),
		).toBe(stem);
		// A room prefix belongs to the wall, not to the station's name.
		expect(
			evseDeviceKeyOf(
				"button.jardin_wallbox_pulsar_max_sn_1331158_resume_schedule",
			),
		).toBe(stem);
	});

	it("keeps two stations of one model apart", () => {
		expect(
			evseDeviceKeyOf(
				"sensor.wallbox_pulsar_max_sn_1331158_status_description",
			),
		).toBe("wallbox_pulsar_max_sn_1331158");
		expect(
			evseDeviceKeyOf(
				"sensor.wallbox_pulsar_max_sn_9999999_status_description",
			),
		).toBe("wallbox_pulsar_max_sn_9999999");
	});

	it("keeps numbered chargers apart and cuts at the first setting", () => {
		expect(evseDeviceKeyOf("sensor.wallbox_1_status")).toBe("wallbox_1");
		expect(evseDeviceKeyOf("sensor.wallbox_2_power")).toBe("wallbox_2");
		expect(evseDeviceKeyOf("sensor.wallbox_garage_status")).toBe(
			"wallbox_garage",
		);
		expect(evseDeviceKeyOf("number.wallbox_garage_max_current")).toBe(
			"wallbox_garage",
		);
	});
});

describe("resolveRoomCells — domain mapping", () => {
	it("maps each room entity to its own domain card", () => {
		const specs = resolveRoomCells(undefined, [
			"light.lampe_salon",
			"sensor.salon_temperature",
			"media_player.salon_tv",
		]);

		expect(specs.map((spec) => [spec.kind, spec.entityId])).toEqual([
			["domain", "light.lampe_salon"],
			["domain", "sensor.salon_temperature"],
			["domain", "media_player.salon_tv"],
		]);
	});

	it("returns nothing for an empty room", () => {
		expect(resolveRoomCells("salon", [])).toEqual([]);
	});

	it("drops duplicate ids so a cell never renders twice", () => {
		const specs = resolveRoomCells(undefined, [
			"light.lampe_salon",
			"light.lampe_salon",
		]);
		expect(specs).toHaveLength(1);
	});
});

describe("resolveRoomCells — boiler", () => {
	const entities = store([
		entity("water_heater.ballon_ecs", "eco", {
			friendly_name: "Ballon ECS",
			current_temperature: 54,
			temperature: 55,
		}),
		entity("sensor.ballon_ecs_dhw_storage_temperature", "54.2", {
			device_class: "temperature",
			unit_of_measurement: "°C",
		}),
		entity("binary_sensor.ballon_ecs_dhw_charging", "on"),
		entity("number.ballon_ecs_dhw_temperature", "55"),
	]);

	it("pairs the boiler with the probe and contact of its own stem", () => {
		const specs = resolveRoomCells(
			"buanderie",
			[
				"water_heater.ballon_ecs",
				"sensor.ballon_ecs_dhw_storage_temperature",
				"binary_sensor.ballon_ecs_dhw_charging",
				"number.ballon_ecs_dhw_temperature",
			],
			entities,
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "water_heater",
			entityId: "water_heater.ballon_ecs",
			temperatureSensorId: "sensor.ballon_ecs_dhw_storage_temperature",
			chargingBinaryId: "binary_sensor.ballon_ecs_dhw_charging",
			targetNumberId: "number.ballon_ecs_dhw_temperature",
		});
	});

	it("keeps two boilers on their own probes", () => {
		const twoBoilers = store([
			...Object.values(entities),
			entity("water_heater.ballon_ecs_2", "eco", {
				friendly_name: "Ballon ECS 2",
			}),
			entity("sensor.ballon_ecs_2_dhw_storage_temperature", "61", {
				device_class: "temperature",
			}),
		]);

		const specs = resolveRoomCells(
			"buanderie",
			[
				"water_heater.ballon_ecs",
				"water_heater.ballon_ecs_2",
				"sensor.ballon_ecs_dhw_storage_temperature",
				"sensor.ballon_ecs_2_dhw_storage_temperature",
			],
			twoBoilers,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "water_heater.ballon_ecs")).toMatchObject({
			temperatureSensorId: "sensor.ballon_ecs_dhw_storage_temperature",
		});
		expect(specFor(specs, "water_heater.ballon_ecs_2")).toMatchObject({
			temperatureSensorId: "sensor.ballon_ecs_2_dhw_storage_temperature",
		});
	});

	it("degrades to the boiler's own attributes when no probe exists", () => {
		const specs = resolveRoomCells(
			"buanderie",
			["water_heater.ballon_ecs"],
			store([entity("water_heater.ballon_ecs", "electric")]),
		);

		expect(specs).toHaveLength(1);
		expect(specs[0].kind).toBe("water_heater");
		expect(specs[0].temperatureSensorId).toBeUndefined();
		expect(specs[0].chargingBinaryId).toBeUndefined();
		expect(specs[0].targetNumberId).toBeUndefined();
	});
});

describe("resolveRoomCells — charging stations", () => {
	const entities = store([
		entity("sensor.wallbox_garage_status", "charging"),
		entity("sensor.wallbox_garage_power", "7420", {
			unit_of_measurement: "W",
			device_class: "power",
		}),
		entity("switch.wallbox_garage_pause_resume", "on"),
		entity("number.wallbox_garage_current_limit", "16"),
		entity("sensor.wallbox_abri_status", "ready"),
		entity("sensor.wallbox_abri_power", "0", {
			unit_of_measurement: "W",
		}),
	]);

	it("groups a station's state, power, control and limit", () => {
		const specs = resolveRoomCells(
			"energie",
			[
				"sensor.wallbox_garage_status",
				"sensor.wallbox_garage_power",
				"switch.wallbox_garage_pause_resume",
				"number.wallbox_garage_current_limit",
			],
			entities,
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "ev_charger",
			entityId: "sensor.wallbox_garage_status",
			powerEntityId: "sensor.wallbox_garage_power",
			toggleEntityId: "switch.wallbox_garage_pause_resume",
			currentLimitEntityId: "number.wallbox_garage_current_limit",
		});
	});

	it("does not cross two charging stations", () => {
		const specs = resolveRoomCells(
			"energie",
			["sensor.wallbox_garage_status", "sensor.wallbox_abri_status"],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "sensor.wallbox_garage_status")).toMatchObject({
			powerEntityId: "sensor.wallbox_garage_power",
			toggleEntityId: "switch.wallbox_garage_pause_resume",
		});
		expect(specFor(specs, "sensor.wallbox_abri_status")).toMatchObject({
			powerEntityId: "sensor.wallbox_abri_power",
		});
		expect(
			specFor(specs, "sensor.wallbox_abri_status")?.toggleEntityId,
		).toBeUndefined();
	});

	it("keeps a station readable without any store", () => {
		const specs = resolveRoomCells(undefined, [
			"sensor.wallbox_garage_status",
			"sensor.wallbox_garage_power",
			"switch.wallbox_garage_pause_resume",
		]);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "ev_charger",
			entityId: "sensor.wallbox_garage_status",
			powerEntityId: "sensor.wallbox_garage_power",
			toggleEntityId: "switch.wallbox_garage_pause_resume",
		});
	});
});

describe("resolveRoomCells — cold appliances", () => {
	const entities = store([
		entity("sensor.refrigerateur_temperature", "4.2", {
			device_class: "temperature",
		}),
		entity("binary_sensor.refrigerateur_porte", "off", {
			device_class: "door",
		}),
		entity("switch.refrigerateur_eco", "on"),
		entity("sensor.congelateur_temperature", "-18", {
			device_class: "temperature",
		}),
		entity("binary_sensor.congelateur_porte", "off", {
			device_class: "door",
		}),
	]);

	it("merges the probe, the door and the eco mode of one fridge", () => {
		const specs = resolveRoomCells(
			"cuisine",
			[
				"sensor.refrigerateur_temperature",
				"binary_sensor.refrigerateur_porte",
				"switch.refrigerateur_eco",
			],
			entities,
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "fridge",
			entityId: "sensor.refrigerateur_temperature",
			doorEntityId: "binary_sensor.refrigerateur_porte",
			ecoSwitchEntityId: "switch.refrigerateur_eco",
		});
	});

	it("keeps the freezer out of the fridge", () => {
		const specs = resolveRoomCells(
			"cuisine",
			[
				"sensor.refrigerateur_temperature",
				"binary_sensor.refrigerateur_porte",
				"sensor.congelateur_temperature",
				"binary_sensor.congelateur_porte",
			],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "sensor.refrigerateur_temperature")).toMatchObject({
			doorEntityId: "binary_sensor.refrigerateur_porte",
		});
		expect(specFor(specs, "sensor.congelateur_temperature")).toMatchObject({
			doorEntityId: "binary_sensor.congelateur_porte",
		});
	});

	it("draws a door-only appliance as its own cell", () => {
		const specs = resolveRoomCells(undefined, [
			"binary_sensor.congelateur_porte",
		]);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "fridge",
			entityId: "binary_sensor.congelateur_porte",
		});
		expect(specs[0].doorEntityId).toBeUndefined();
	});
});

describe("resolveRoomCells — one appliance, two compartments", () => {
	const live = store([
		entity("sensor.refrigerateur", "on"),
		entity("sensor.refrigerateur_freezer_temp", "-18", {
			device_class: "temperature",
			unit_of_measurement: "°C",
		}),
		entity("sensor.refrigerateur_fridge_temp", "7", {
			device_class: "temperature",
			unit_of_measurement: "°C",
		}),
		entity("sensor.refrigerateur_ssid", "Lord of the Wi-fi"),
		entity("binary_sensor.refrigerateur_door_open", "off", {
			device_class: "door",
		}),
		entity("climate.refrigerateur_freezer", "auto"),
		entity("climate.refrigerateur_fridge", "auto"),
		entity("switch.refrigerateur_eco_friendly", "off"),
	]);

	it("merges the probes and the door of one appliance into one cell", () => {
		const specs = resolveRoomCells(
			"cuisine",
			[
				"binary_sensor.refrigerateur_door_open",
				"sensor.refrigerateur_freezer_temp",
				"sensor.refrigerateur_fridge_temp",
			],
			live,
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "fridge",
			entityId: "sensor.refrigerateur_fridge_temp",
			doorEntityId: "binary_sensor.refrigerateur_door_open",
			ecoSwitchEntityId: "switch.refrigerateur_eco_friendly",
		});
		expect(specs[0].secondaryEntityIds).toEqual(
			expect.arrayContaining(["sensor.refrigerateur_freezer_temp"]),
		);
	});

	it("keeps a second freezer out of the kitchen fridge", () => {
		const withFreezer = store([
			...Object.values(live),
			entity("sensor.congelateur_garage_temp", "-20", {
				device_class: "temperature",
			}),
			entity("binary_sensor.congelateur_garage_porte", "off", {
				device_class: "door",
			}),
		]);

		const specs = resolveRoomCells(
			"cuisine",
			[
				"binary_sensor.refrigerateur_door_open",
				"sensor.refrigerateur_fridge_temp",
				"binary_sensor.congelateur_garage_porte",
			],
			withFreezer,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "sensor.refrigerateur_fridge_temp")).toMatchObject({
			doorEntityId: "binary_sensor.refrigerateur_door_open",
		});
		expect(
			specFor(specs, "binary_sensor.congelateur_garage_porte"),
		).toMatchObject({ kind: "fridge" });
		expect(
			specFor(specs, "binary_sensor.congelateur_garage_porte")?.doorEntityId,
		).toBeUndefined();
	});
});

describe("resolveRoomCells — one charger, many readings", () => {
	const station = (prefix: string) =>
		store([
			entity(`lock.${prefix}_lock`, "unlocked"),
			entity(`switch.${prefix}_pause_resume`, "unavailable"),
			entity(`number.${prefix}_energy_price`, "0.17"),
			entity(`number.${prefix}_maximum_charging_current`, "17"),
			entity(`number.${prefix}_maximum_icp_current`, "20"),
			entity(`sensor.${prefix}_added_energy`, "20.62", {
				device_class: "energy",
			}),
			entity(`sensor.${prefix}_added_green_energy`, "0", {
				device_class: "energy",
			}),
			entity(`sensor.${prefix}_charging_power`, "0", { device_class: "power" }),
			entity(`sensor.${prefix}_max_available_power`, "32", {
				device_class: "current",
			}),
			entity(`sensor.${prefix}_state_of_charge`, "unknown", {
				device_class: "battery",
			}),
			entity(`sensor.${prefix}_status_description`, "Ready"),
			entity(`button.jardin_${prefix}_resume_schedule`, "unknown"),
		]);
	const stem = "wallbox_pulsar_max_sn_1331158";

	it("collapses every reading of one station into one cell", () => {
		const specs = resolveRoomCells(
			"energie",
			[
				`lock.${stem}_lock`,
				`sensor.${stem}_added_energy`,
				`sensor.${stem}_charging_power`,
				`sensor.${stem}_status_description`,
				`number.${stem}_maximum_charging_current`,
			],
			station(stem),
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "ev_charger",
			entityId: `sensor.${stem}_status_description`,
			powerEntityId: `sensor.${stem}_charging_power`,
			toggleEntityId: `switch.${stem}_pause_resume`,
			currentLimitEntityId: `number.${stem}_maximum_charging_current`,
			statusEntityId: undefined,
		});

		// A capped room list falls back to a meter: the state still names it.
		const capped = resolveRoomCells(
			"energie",
			[`sensor.${stem}_added_energy`, `sensor.${stem}_added_green_energy`],
			station(stem),
		);
		expect(capped).toHaveLength(1);
		expect(capped[0]).toMatchObject({
			kind: "ev_charger",
			entityId: `sensor.${stem}_added_energy`,
			statusEntityId: `sensor.${stem}_status_description`,
			powerEntityId: `sensor.${stem}_charging_power`,
		});
	});

	it("keeps two stations of the same model apart", () => {
		const other = "wallbox_pulsar_max_sn_9999999";
		const entities = store([
			...Object.values(station(stem)),
			...Object.values(station(other)),
		]);

		const specs = resolveRoomCells(
			"energie",
			[
				`sensor.${stem}_status_description`,
				`sensor.${other}_status_description`,
			],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(
			specFor(specs, `sensor.${stem}_status_description`)?.powerEntityId,
		).toBe(`sensor.${stem}_charging_power`);
		expect(
			specFor(specs, `sensor.${other}_status_description`)?.powerEntityId,
		).toBe(`sensor.${other}_charging_power`);
	});

	it("keeps numbered chargers apart", () => {
		const entities = store([
			entity("sensor.wallbox_1_status", "charging"),
			entity("sensor.wallbox_1_power", "7420", { device_class: "power" }),
			entity("switch.wallbox_1_pause_resume", "on"),
			entity("sensor.wallbox_2_status", "ready"),
			entity("sensor.wallbox_2_power", "0", { device_class: "power" }),
		]);

		const specs = resolveRoomCells(
			"energie",
			["sensor.wallbox_1_status", "sensor.wallbox_2_status"],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "sensor.wallbox_1_status")?.powerEntityId).toBe(
			"sensor.wallbox_1_power",
		);
		expect(specFor(specs, "sensor.wallbox_2_status")?.powerEntityId).toBe(
			"sensor.wallbox_2_power",
		);
	});
});

describe("resolveRoomCells — readings that name the car", () => {
	const home = store([
		entity("lock.tesla_model_3_highland_lock", "locked"),
		entity("cover.tesla_model_3_highland_charge_port_door", "closed"),
		entity("climate.tesla_model_3_highland_climate", "off"),
		entity("sensor.tesla_model_3_highland_battery_level", "78"),
		entity("sensor.ve_autonomie_tesla", "285"),
		entity("sensor.ve_batterie_tesla", "78"),
		entity("sensor.ve_cout_mois", "17.94"),
	]);

	it("draws a car's range sensor as the car cell of its room", () => {
		const specs = resolveRoomCells(
			"energie",
			["sensor.ve_autonomie_tesla", "sensor.ve_cout_mois"],
			home,
		);

		const car = specs.find((spec) => spec.kind === "vehicle_cell");
		expect(car).toMatchObject({ entityId: "lock.tesla_model_3_highland_lock" });
		expect(car?.secondaryEntityIds).toEqual(
			expect.arrayContaining([
				"sensor.ve_autonomie_tesla",
				"sensor.ve_batterie_tesla",
				"sensor.tesla_model_3_highland_battery_level",
			]),
		);
		// A bill is not a car reading: it keeps its own card.
		expect(specFor(specs, "sensor.ve_cout_mois")).toMatchObject({
			kind: "domain",
		});
	});
});

describe("resolveRoomCells — people and vehicles", () => {
	it("pairs each person with their own last-changed sensor", () => {
		const entities = store([
			entity("person.emma", "home", { friendly_name: "Emma" }),
			entity("person.loic", "not_home", { friendly_name: "Loic" }),
			entity("sensor.emma_last_changed", "2026-12-11T10:00:00Z"),
			entity("sensor.loic_last_changed", "2026-12-11T11:00:00Z"),
			entity("device_tracker.emma_phone", "home", {
				latitude: 48.85,
				longitude: 2.35,
				battery_level: 62,
			}),
		]);

		const specs = resolveRoomCells(
			"maison",
			["person.emma", "person.loic"],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "person.emma")).toMatchObject({
			kind: "person",
			lastChangedEntityId: "sensor.emma_last_changed",
			trackerEntityId: "device_tracker.emma_phone",
		});
		expect(specFor(specs, "person.loic")).toMatchObject({
			lastChangedEntityId: "sensor.loic_last_changed",
		});
		expect(specFor(specs, "person.loic")?.trackerEntityId).toBeUndefined();
	});

	it("keeps two vehicles apart when their names share a prefix", () => {
		const entities = store([
			entity("lock.voiture_lock", "locked"),
			entity("cover.voiture_trunk", "closed"),
			entity("climate.voiture_climate", "off"),
			entity("sensor.voiture_battery", "78"),
			entity("lock.voiture_2_lock", "unlocked"),
			entity("cover.voiture_2_trunk", "closed"),
			entity("climate.voiture_2_climate", "off"),
			entity("sensor.voiture_2_battery", "41"),
		]);

		const specs = resolveRoomCells(
			"energie",
			["lock.voiture_lock", "lock.voiture_2_lock"],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "lock.voiture_lock")?.secondaryEntityIds).toEqual(
			expect.arrayContaining(["sensor.voiture_battery"]),
		);
		expect(
			specFor(specs, "lock.voiture_lock")?.secondaryEntityIds,
		).not.toContain("sensor.voiture_2_battery");
		expect(
			specFor(specs, "lock.voiture_2_lock")?.secondaryEntityIds,
		).not.toContain("sensor.voiture_battery");
	});

	it("keeps two people apart when their names share a prefix", () => {
		const entities = store([
			entity("person.emma", "home"),
			entity("person.emma_2", "not_home"),
			entity("sensor.emma_last_changed", "2026-12-11T10:00:00Z"),
			entity("sensor.emma_2_last_changed", "2026-12-11T11:00:00Z"),
			entity("device_tracker.emma_phone", "home"),
			entity("device_tracker.emma_2_phone", "not_home"),
		]);

		const specs = resolveRoomCells(
			"maison",
			["person.emma", "person.emma_2"],
			entities,
		);

		expect(specFor(specs, "person.emma")).toMatchObject({
			lastChangedEntityId: "sensor.emma_last_changed",
			trackerEntityId: "device_tracker.emma_phone",
		});
		expect(specFor(specs, "person.emma_2")).toMatchObject({
			lastChangedEntityId: "sensor.emma_2_last_changed",
			trackerEntityId: "device_tracker.emma_2_phone",
		});
	});

	it("turns a vehicle's parts into one cell, per vehicle", () => {
		const entities = store([
			entity("lock.model_3_lock", "locked"),
			entity("cover.model_3_trunk", "closed"),
			entity("climate.model_3_climate", "off"),
			entity("sensor.model_3_battery", "78"),
			entity("lock.zoe_lock", "unlocked"),
			entity("cover.zoe_trunk", "closed"),
			entity("climate.zoe_climate", "off"),
			entity("sensor.zoe_battery", "41"),
		]);

		const specs = resolveRoomCells(
			"energie",
			["lock.model_3_lock", "lock.zoe_lock"],
			entities,
		);

		expect(specs).toHaveLength(2);
		expect(specFor(specs, "lock.model_3_lock")).toMatchObject({
			kind: "vehicle_cell",
			entityId: "lock.model_3_lock",
		});
		expect(specFor(specs, "lock.model_3_lock")?.secondaryEntityIds).toEqual(
			expect.arrayContaining(["sensor.model_3_battery", "cover.model_3_trunk"]),
		);
		expect(specFor(specs, "lock.zoe_lock")).toMatchObject({
			kind: "vehicle_cell",
			entityId: "lock.zoe_lock",
		});
		expect(specFor(specs, "lock.zoe_lock")?.secondaryEntityIds).not.toContain(
			"sensor.model_3_battery",
		);
	});
});

describe("resolveRoomCells — room options", () => {
	const salon = store([
		entity("sensor.salon_temperature", "19.4", {
			device_class: "temperature",
		}),
		entity("climate.radiateur_salon", "heat"),
		entity("schedule.salon_heating", "on"),
	]);

	it("attaches the room's schedule to its thermostat and probe", () => {
		const specs = resolveRoomCells(
			"salon",
			["sensor.salon_temperature", "climate.radiateur_salon"],
			salon,
		);

		expect(specFor(specs, "sensor.salon_temperature")).toMatchObject({
			scheduleEntityId: "schedule.salon_heating",
		});
		expect(specFor(specs, "climate.radiateur_salon")).toMatchObject({
			scheduleEntityId: "schedule.salon_heating",
		});
	});

	it("links a kitchen display timer to the room's player", () => {
		const cuisine = store([
			entity("sensor.nesthub7ade_timers", "1"),
			entity("media_player.cuisine", "idle"),
		]);

		const specs = resolveRoomCells(
			"cuisine",
			["sensor.nesthub7ade_timers", "media_player.cuisine"],
			cuisine,
		);

		expect(specFor(specs, "sensor.nesthub7ade_timers")).toMatchObject({
			tapTargetEntityId: "media_player.cuisine",
		});
	});

	it("gives a session sensor the lock and the leave script", () => {
		const bureau = store([
			entity("sensor.pc_bureau_loggeduser", "loic"),
			entity("lock.bureau_door", "locked"),
			entity("script.home_leave", "off"),
		]);

		const specs = resolveRoomCells(
			"bureau",
			["sensor.pc_bureau_loggeduser", "lock.bureau_door"],
			bureau,
		);

		expect(specFor(specs, "sensor.pc_bureau_loggeduser")).toMatchObject({
			lockEntityId: "lock.bureau_door",
			leaveScriptEntityId: "script.home_leave",
		});
	});

	it("keeps a charging session bill out of the PC session wiring", () => {
		const energie = store([
			entity("sensor.ve_cout_session_recharge", "1.65", {
				friendly_name: "VE Coût Session Recharge",
			}),
			entity("lock.energie_door", "locked"),
			entity("script.home_leave", "off"),
		]);

		const specs = resolveRoomCells(
			"energie",
			["sensor.ve_cout_session_recharge", "lock.energie_door"],
			energie,
		);

		expect(specFor(specs, "sensor.ve_cout_session_recharge")).toMatchObject({
			kind: "domain",
		});
		expect(
			specFor(specs, "sensor.ve_cout_session_recharge")?.lockEntityId,
		).toBeUndefined();
		expect(
			specFor(specs, "sensor.ve_cout_session_recharge")?.leaveScriptEntityId,
		).toBeUndefined();
	});

	it("labels the presence script `Auto` and skips its inspector", () => {
		const maison = store([
			entity("script.home_arrive", "off"),
			entity("person.emma", "home"),
		]);

		const specs = resolveRoomCells("maison", ["script.home_arrive"], maison);

		expect(specs[0]).toMatchObject({
			kind: "domain",
			stateDisplay: "Auto",
			disableHoldModal: true,
		});
	});

	it("locks an appliance boost timer into its evening window", () => {
		const buanderie = store([
			entity("timer.hot_water_boost", "idle", { duration: "0:30:00" }),
			entity("script.boost_hot_water", "off"),
		]);

		const specs = resolveRoomCells(
			"buanderie",
			["timer.hot_water_boost"],
			buanderie,
		);

		expect(specs[0]).toMatchObject({
			lockedHours: [19, 23],
			startScriptEntityId: "script.boost_hot_water",
			idleLabel: "En attente",
		});
	});
});

describe("resolveRoomCells — smart displays", () => {
	it("gives one hub cell per device, with its own controls", () => {
		const entities = store([
			entity("sensor.nesthub_1_timers", "unavailable", {
				next_timer_status: "none",
			}),
			entity("sensor.nesthub_1_alarms", "unavailable", {
				next_alarm_status: "none",
			}),
			entity("sensor.nesthub_2_timers", "unavailable", {
				next_timer_status: "none",
			}),
			entity("number.nesthub_1_alarm_volume", "35"),
			entity("switch.nesthub_1_do_not_disturb", "off"),
			entity("button.nesthub_1_reboot", "unknown"),
			entity("media_player.nesthub_1", "idle"),
			entity("media_player.nesthub_2", "idle"),
		]);

		const specs = resolveRoomCells(
			"cuisine",
			["sensor.nesthub_1_timers", "sensor.nesthub_2_timers"],
			entities,
		);

		expect(specs.filter((spec) => spec.kind === "nest_hub")).toHaveLength(2);
		expect(specFor(specs, "sensor.nesthub_1_timers")).toMatchObject({
			kind: "nest_hub",
			timersEntityId: "sensor.nesthub_1_timers",
			alarmsEntityId: "sensor.nesthub_1_alarms",
			alarmVolumeEntityId: "number.nesthub_1_alarm_volume",
			dndSwitchEntityId: "switch.nesthub_1_do_not_disturb",
			rebootButtonEntityId: "button.nesthub_1_reboot",
			mediaPlayerEntityId: "media_player.nesthub_1",
		});
		// The device number is part of the key: hub 2 borrows nothing from hub 1.
		expect(specFor(specs, "sensor.nesthub_2_timers")).toMatchObject({
			kind: "nest_hub",
			timersEntityId: "sensor.nesthub_2_timers",
			mediaPlayerEntityId: "media_player.nesthub_2",
		});
		expect(
			specFor(specs, "sensor.nesthub_2_timers")?.alarmsEntityId,
		).toBeUndefined();
		expect(
			specFor(specs, "sensor.nesthub_2_timers")?.alarmVolumeEntityId,
		).toBeUndefined();
	});

	it("pulls the controls of a hub named after its room", () => {
		const entities = store([
			entity("sensor.cuisine_timers", "unavailable", {
				next_timer_status: "none",
			}),
			entity("sensor.cuisine_alarms", "on", { next_alarm_status: "set" }),
			entity("number.cuisine_alarm_volume", "35"),
			entity("switch.cuisine_do_not_disturb", "off"),
			entity("media_player.cuisine", "idle"),
		]);

		const specs = resolveRoomCells(
			"cuisine",
			["sensor.cuisine_timers"],
			entities,
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			kind: "nest_hub",
			entityId: "sensor.cuisine_timers",
			timersEntityId: "sensor.cuisine_timers",
			alarmsEntityId: "sensor.cuisine_alarms",
			alarmVolumeEntityId: "number.cuisine_alarm_volume",
			dndSwitchEntityId: "switch.cuisine_do_not_disturb",
			mediaPlayerEntityId: "media_player.cuisine",
		});
		expect(specs[0].rebootButtonEntityId).toBeUndefined();
	});

	it("prefers the timers reading over the alarms one", () => {
		const entities = store([
			entity("sensor.cuisine_alarms", "on", { next_alarm_status: "set" }),
			entity("sensor.cuisine_timers", "unavailable", {
				next_timer_status: "none",
			}),
		]);

		const specs = resolveRoomCells(
			"cuisine",
			["sensor.cuisine_alarms", "sensor.cuisine_timers"],
			entities,
		);

		expect(specs).toHaveLength(1);
		expect(specs[0]).toMatchObject({
			entityId: "sensor.cuisine_timers",
			alarmsEntityId: "sensor.cuisine_alarms",
		});
	});
});

describe("resolveRoomCells — light groups and shortcuts", () => {
	it("groups the two halves of one fixture", () => {
		const specs = resolveRoomCells(undefined, [
			"light.lampe_bureau_gauche",
			"light.lampe_bureau_droite",
			"light.lampe_salon",
		]);

		expect(specs).toHaveLength(2);
		expect(specs[0]).toMatchObject({
			kind: "group_light",
			entityId: "light.lampe_bureau_gauche",
			entityIds: ["light.lampe_bureau_gauche", "light.lampe_bureau_droite"],
		});
		expect(specFor(specs, "light.lampe_salon")?.kind).toBe("domain");
	});

	it("offers two kitchen shortcuts only when the room is thin", () => {
		const thin = resolveRoomCells("cuisine", [
			"light.lampe_cuisine",
			"climate.cuisine_radiateur",
		]);

		// A shortcut has its own cell id: it must never mask the real cell.
		expect(new Set(thin.map((spec) => spec.cellId ?? spec.entityId)).size).toBe(
			thin.length,
		);
		const record = toCellSpecRecord(thin);
		expect(record?.["light.lampe_cuisine"]).toMatchObject({ kind: "domain" });
		expect(record?.["climate.cuisine_radiateur"]).toMatchObject({
			kind: "domain",
		});

		expect(thin.filter((spec) => spec.kind === "shortcut")).toEqual([
			expect.objectContaining({
				entityId: "light.lampe_cuisine",
				labelOverride: "Éclairage",
			}),
			expect.objectContaining({
				entityId: "climate.cuisine_radiateur",
				labelOverride: "Chauffage",
			}),
		]);

		const full = resolveRoomCells("cuisine", [
			"light.lampe_cuisine",
			"climate.cuisine_radiateur",
			"media_player.cuisine",
			"vacuum.robot_cuisine",
		]);
		expect(full.filter((spec) => spec.kind === "shortcut")).toEqual([]);
	});

	it("never adds shortcuts outside the kitchen", () => {
		const specs = resolveRoomCells("salon", ["light.lampe_salon"]);
		expect(specs.filter((spec) => spec.kind === "shortcut")).toEqual([]);
	});
});

describe("resolveRoomCells — explicit configuration", () => {
	it("uses the configured cells in room order", () => {
		const explicit: Record<string, RoomCellSpec> = {
			"light.lampe_salon": {
				kind: "group_light",
				entityId: "light.lampe_salon",
				entityIds: ["light.lampe_salon", "light.lampe_bureau"],
				labelOverride: "Lampes",
			},
			"sensor.salon_temperature": {
				kind: "domain",
				entityId: "sensor.salon_temperature",
			},
		};

		const specs = resolveRoomCells(
			"salon",
			["sensor.salon_temperature", "light.lampe_salon"],
			{},
			explicit,
		);

		expect(specs.map((spec) => spec.entityId)).toEqual([
			"sensor.salon_temperature",
			"light.lampe_salon",
		]);
		expect(specs[1].labelOverride).toBe("Lampes");
	});

	it("keeps a configured cell that is not in the room list yet", () => {
		const specs = resolveRoomCells(
			"salon",
			["light.lampe_salon"],
			{},
			{
				"switch.prise_salon": {
					kind: "domain",
					entityId: "switch.prise_salon",
				},
			},
		);

		expect(specs.map((spec) => spec.entityId)).toEqual(["switch.prise_salon"]);
	});
});

describe("toCellSpecRecord", () => {
	it("keys the record by the representative entity", () => {
		expect(
			toCellSpecRecord([
				{ kind: "domain", entityId: "light.lampe" },
				{ kind: "domain", entityId: "sensor.salon" },
			]),
		).toEqual({
			"light.lampe": { kind: "domain", entityId: "light.lampe" },
			"sensor.salon": { kind: "domain", entityId: "sensor.salon" },
		});
	});

	it("returns undefined for an empty room", () => {
		expect(toCellSpecRecord([])).toBeUndefined();
	});
});

describe("resolveRoomCells — pairing without the store", () => {
	it("pairs a slug-named probe with its boiler", () => {
		const specs = resolveRoomCells("buanderie", [
			"water_heater.ballon",
			"sensor.ballon_probe",
			"light.lampe_buanderie",
		]);

		expect(specFor(specs, "water_heater.ballon")).toMatchObject({
			kind: "water_heater",
			temperatureSensorId: "sensor.ballon_probe",
		});
		// The probe is the boiler's own reading, not a sensor tile next to it.
		expect(specFor(specs, "sensor.ballon_probe")).toBeUndefined();
	});
});

describe("vehicleRoomCells", () => {
	const car = (stem: string, namesRoom = false) => [
		entity(`lock.${stem}_lock`, "locked"),
		entity(`cover.${stem}_cover`, "closed"),
		entity(`climate.${stem}_climate`, "off"),
		entity(`sensor.${stem}_battery`, "72"),
		...(namesRoom ? [entity(`sensor.${stem}_charge_power`, "7.4")] : []),
	];

	it("parks a vehicle in the room its entities name", () => {
		const cells = vehicleRoomCells(
			store([...car("tesla_model_3", true), entity("light.cuisine_spot")]),
		);

		expect(cells).toHaveLength(1);
		expect(cells[0].roomKey).toBe("energie");
		expect(cells[0].stem).toBe("tesla_model_3");
		expect(cells[0].spec).toMatchObject({
			kind: "vehicle_cell",
			entityId: "lock.tesla_model_3_lock",
		});
	});

	it("keeps two vehicles of one prefix apart", () => {
		const cells = vehicleRoomCells(
			store([...car("voiture", true), ...car("voiture_2", true)]),
		);

		const specs = cells.map((cell) => cell.spec);
		expect(specs.map((spec) => spec.entityId).sort()).toEqual([
			"lock.voiture_2_lock",
			"lock.voiture_lock",
		]);
		// The first car never borrows the second one's sensors.
		const first = specs.find((spec) => spec.entityId === "lock.voiture_lock");
		expect(first?.secondaryEntityIds).toContain("sensor.voiture_charge_power");
		expect(first?.secondaryEntityIds).not.toContain(
			"sensor.voiture_2_charge_power",
		);
	});

	it("has no cell for a vehicle whose entities name no room", () => {
		expect(vehicleRoomCells(store(car("car")))).toEqual([]);
	});
});

describe("specForStandaloneCard", () => {
	it("maps the optional entities of a boiler card by domain", () => {
		expect(
			specForStandaloneCard("water_heater", "water_heater.ballon", [
				"sensor.ballon_temp",
				"binary_sensor.ballon_charging",
				"number.ballon_target",
			]),
		).toMatchObject({
			kind: "water_heater",
			temperatureSensorId: "sensor.ballon_temp",
			chargingBinaryId: "binary_sensor.ballon_charging",
			targetNumberId: "number.ballon_target",
		});
	});

	it("maps the optional entities of a charging station", () => {
		expect(
			specForStandaloneCard("ev_charger", "sensor.borne_status", [
				"sensor.borne_power",
				"switch.borne_pause",
				"number.borne_limit",
			]),
		).toMatchObject({
			kind: "ev_charger",
			powerEntityId: "sensor.borne_power",
			toggleEntityId: "switch.borne_pause",
			currentLimitEntityId: "number.borne_limit",
		});
	});

	it("maps a fridge and a person", () => {
		expect(
			specForStandaloneCard("fridge", "sensor.frigo_temperature", [
				"binary_sensor.frigo_porte",
				"switch.frigo_eco",
			]),
		).toMatchObject({
			kind: "fridge",
			doorEntityId: "binary_sensor.frigo_porte",
			ecoSwitchEntityId: "switch.frigo_eco",
		});

		expect(
			specForStandaloneCard("person", "person.emma", [
				"sensor.emma_last_changed",
				"device_tracker.emma_phone",
			]),
		).toMatchObject({
			kind: "person",
			lastChangedEntityId: "sensor.emma_last_changed",
			trackerEntityId: "device_tracker.emma_phone",
		});
	});

	it("maps every partner role of a smart display", () => {
		expect(
			specForStandaloneCard("nest_hub", "sensor.cuisine_timers", [
				"media_player.cuisine",
				"sensor.cuisine_alarms",
				"number.cuisine_alarm_volume",
				"switch.cuisine_do_not_disturb",
				"button.cuisine_reboot",
			]),
		).toMatchObject({
			kind: "nest_hub",
			entityId: "sensor.cuisine_timers",
			mediaPlayerEntityId: "media_player.cuisine",
			timersEntityId: "sensor.cuisine_timers",
			alarmsEntityId: "sensor.cuisine_alarms",
			alarmVolumeEntityId: "number.cuisine_alarm_volume",
			dndSwitchEntityId: "switch.cuisine_do_not_disturb",
			rebootButtonEntityId: "button.cuisine_reboot",
		});
	});

	it("keeps a smart display card usable with one selected entity", () => {
		expect(
			specForStandaloneCard("nest_hub", "media_player.nesthub7ade"),
		).toMatchObject({
			kind: "nest_hub",
			entityId: "media_player.nesthub7ade",
			mediaPlayerEntityId: "media_player.nesthub7ade",
		});
		expect(
			specForStandaloneCard("nest_hub", "sensor.cuisine_timers")
				?.alarmsEntityId,
		).toBeUndefined();
	});

	it("has no spec for a plain domain card", () => {
		expect(specForStandaloneCard("sensor", "sensor.salon")).toBeUndefined();
	});

	it("maps a vehicle card and every related entity it carries", () => {
		expect(
			specForStandaloneCard("car", "sensor.audi_location", [
				"lock.audi",
				"sensor.audi_battery",
			]),
		).toEqual({
			kind: "vehicle_cell",
			entityId: "sensor.audi_location",
			secondaryEntityIds: ["lock.audi", "sensor.audi_battery"],
		});
		// A vehicle with no related entity stays one cell, not an empty list.
		expect(specForStandaloneCard("car", "sensor.audi_location")).toEqual({
			kind: "vehicle_cell",
			entityId: "sensor.audi_location",
		});
	});

	it("carries the card's own title as the cell label", () => {
		for (const [type, entityId] of [
			["water_heater", "water_heater.ballon"],
			["ev_charger", "sensor.borne_status"],
			["fridge", "sensor.frigo_temperature"],
			["nest_hub", "sensor.cuisine_timers"],
			["person", "person.emma"],
			["car", "sensor.audi_location"],
		] as const) {
			expect(
				specForStandaloneCard(type, entityId, [], "  Mon appareil  "),
			).toMatchObject({ labelOverride: "Mon appareil" });
		}
		// A blank title adds nothing, and a plain domain card keeps no spec.
		expect(
			specForStandaloneCard("fridge", "sensor.frigo_temperature", [], "   "),
		).not.toHaveProperty("labelOverride");
		expect(
			specForStandaloneCard("sensor", "sensor.salon", [], "Salon"),
		).toBeUndefined();
	});
});

describe("smart display candidates", () => {
	const option = (entityId: string, friendlyName: string) => ({
		entityId,
		friendlyName,
	});

	it("offers a player and the two readings a display counts down", () => {
		for (const id of [
			"media_player.cuisine",
			"sensor.cuisine_timers",
			"sensor.cuisine_alarms",
		]) {
			expect(isSmartDisplayPrimaryCandidate(id)).toBe(true);
		}
		// Settings and the IP sensor belong to a card, they are not one.
		for (const id of [
			"number.cuisine_alarm_volume",
			"switch.cuisine_do_not_disturb",
			"button.cuisine_reboot",
			"sensor.cuisine_device",
			"sensor.living_temperature",
		]) {
			expect(isSmartDisplayPrimaryCandidate(id)).toBe(false);
		}
	});

	it("suggests the picked display's partners and its own player", () => {
		const suggested = suggestedNestHubRelatedIds("sensor.cuisine_timers", [
			option("sensor.cuisine_timers", "Cuisine Timers"),
			option("sensor.cuisine_alarms", "Cuisine Alarms"),
			option("number.cuisine_alarm_volume", "Cuisine Alarm Volume"),
			option("switch.cuisine_do_not_disturb", "Cuisine Do Not Disturb"),
			option("button.cuisine_reboot", "Cuisine Reboot"),
			option("media_player.cuisine", "Cuisine"),
			option("sensor.cuisine_device", "Cuisine Device"),
			// Another display of the same home never joins.
			option("sensor.salon_alarms", "Salon Alarms"),
			option("media_player.salon", "Salon"),
		]);

		expect([...suggested].sort()).toEqual([
			"button.cuisine_reboot",
			"media_player.cuisine",
			"number.cuisine_alarm_volume",
			"sensor.cuisine_alarms",
			"switch.cuisine_do_not_disturb",
		]);
	});

	it("keeps two numbered displays apart", () => {
		const candidates = [
			option("sensor.nesthub_1_timers", "Nesthub 1 Timers"),
			option("sensor.nesthub_1_alarms", "Nesthub 1 Alarms"),
			option("number.nesthub_1_alarm_volume", "Nesthub 1 Alarm Volume"),
			option("media_player.nesthub_1", "Nesthub 1"),
			option("sensor.nesthub_2_timers", "Nesthub 2 Timers"),
			option("sensor.nesthub_2_alarms", "Nesthub 2 Alarms"),
			option("media_player.nesthub_2", "Nesthub 2"),
		];

		expect(
			[
				...suggestedNestHubRelatedIds("sensor.nesthub_1_timers", candidates),
			].sort(),
		).toEqual([
			"media_player.nesthub_1",
			"number.nesthub_1_alarm_volume",
			"sensor.nesthub_1_alarms",
		]);
		expect(
			[
				...suggestedNestHubRelatedIds("media_player.nesthub_2", candidates),
			].sort(),
		).toEqual(["sensor.nesthub_2_alarms", "sensor.nesthub_2_timers"]);
	});
});
