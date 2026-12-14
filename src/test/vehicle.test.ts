import { describe, expect, it } from "vitest";
import { resolveVehicleSnapshot, vehicleEntityIds } from "@/lib/vehicle";

const entities = {
	"lock.car": { entity_id: "lock.car", state: "locked", attributes: {} },
	"sensor.car_battery": {
		entity_id: "sensor.car_battery",
		state: "78",
		attributes: { unit_of_measurement: "%" },
	},
	"sensor.car_range": {
		entity_id: "sensor.car_range",
		state: "420",
		attributes: {},
	},
	"binary_sensor.car_charging": {
		entity_id: "binary_sensor.car_charging",
		state: "on",
		attributes: {},
	},
	"sensor.car_tyre_fl": {
		entity_id: "sensor.car_tyre_fl",
		state: "2.4",
		attributes: {},
	},
} as never;

describe("resolveVehicleSnapshot", () => {
	it("maps the linked entities by keyword", () => {
		expect(resolveVehicleSnapshot(entities, "lock.car")).toMatchObject({
			lockEntityId: "lock.car",
			locked: true,
			batteryPct: 78,
			rangeKm: 420,
			charging: true,
			tyreBar: { fl: 2.4 },
		});
	});

	it("returns an empty snapshot when nothing is linked", () => {
		expect(resolveVehicleSnapshot({} as never, "lock.car")).toEqual({
			charging: false,
			preconditioning: false,
		});
	});

	it("ignores entities that merely contain the vehicle name", () => {
		const home = {
			"lock.car": {
				entity_id: "lock.car",
				state: "locked",
				attributes: {},
			},
			"sensor.carport_battery": {
				entity_id: "sensor.carport_battery",
				state: "12",
				attributes: {},
			},
		} as never;

		expect(resolveVehicleSnapshot(home, "lock.car")).toEqual({
			charging: false,
			preconditioning: false,
			lockEntityId: "lock.car",
			locked: true,
		});
	});

	it("reads a French battery sensor as the charge level", () => {
		const home = {
			"lock.car": {
				entity_id: "lock.car",
				state: "locked",
				attributes: {},
			},
			"sensor.ve_batterie_tesla": {
				entity_id: "sensor.ve_batterie_tesla",
				state: "78",
				attributes: { unit_of_measurement: "%" },
			},
		} as never;

		expect(
			resolveVehicleSnapshot(home, "lock.car", [
				"sensor.ve_batterie_tesla",
			] as never),
		).toMatchObject({ batteryPct: 78 });
	});

	it("never reads a charging bill as a charging state", () => {
		const home = {
			"lock.car": {
				entity_id: "lock.car",
				state: "locked",
				attributes: {},
			},
			"sensor.ve_cout_session_recharge": {
				entity_id: "sensor.ve_cout_session_recharge",
				state: "on",
				attributes: { unit_of_measurement: "€" },
			},
		} as never;

		expect(
			resolveVehicleSnapshot(home, "lock.car", [
				"sensor.ve_cout_session_recharge",
			] as never),
		).toMatchObject({ charging: false });
	});

	it("keeps the stem to the vehicle name so house sensors are ignored", () => {
		const home = {
			"lock.demo_car": {
				entity_id: "lock.demo_car",
				state: "locked",
				attributes: {},
			},
			"sensor.demo_battery": {
				entity_id: "sensor.demo_battery",
				state: "12",
				attributes: {},
			},
			"sensor.demo_car_soc": {
				entity_id: "sensor.demo_car_soc",
				state: "64",
				attributes: {},
			},
		} as never;

		expect(resolveVehicleSnapshot(home, "lock.demo_car")).toMatchObject({
			batteryPct: 64,
		});
	});
});

const hassEntity = (entityId: string, state = "on") =>
	({
		entity_id: entityId,
		state,
		attributes: { friendly_name: entityId.split(".")[1] },
	}) as never;

describe("vehicleEntityIds", () => {
	const home = [
		hassEntity("lock.tesla_model_3_highland_lock", "locked"),
		hassEntity("cover.tesla_model_3_highland_trunk", "closed"),
		hassEntity("climate.tesla_model_3_highland_climate", "off"),
		hassEntity("sensor.tesla_model_3_highland_battery_level", "78"),
		hassEntity("sensor.ve_autonomie_tesla", "285"),
		hassEntity("sensor.ve_batterie_tesla", "78"),
		hassEntity("sensor.ve_cout_mois", "17.94"),
		hassEntity("sensor.salon_temperature", "19.4"),
	];

	it("links the readings that name the car, never the house bills", () => {
		const ids = vehicleEntityIds(home);

		expect(ids.has("sensor.ve_autonomie_tesla")).toBe(true);
		expect(ids.has("sensor.ve_batterie_tesla")).toBe(true);
		expect(ids.has("sensor.tesla_model_3_highland_battery_level")).toBe(true);
		expect(ids.has("sensor.ve_cout_mois")).toBe(false);
		expect(ids.has("sensor.salon_temperature")).toBe(false);
	});

	it("has no vehicle when the home exposes no car parts", () => {
		expect(
			vehicleEntityIds([hassEntity("sensor.salon_temperature")]).size,
		).toBe(0);
	});
});
