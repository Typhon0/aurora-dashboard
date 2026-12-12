import { describe, expect, it } from "vitest";
import { resolveVehicleSnapshot } from "@/lib/vehicle";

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
