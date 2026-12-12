import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import { groupByRoom } from "@/lib/rooms";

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

const group = (entities: HassEntity[]) =>
	groupByRoom(Object.fromEntries(entities.map((e) => [e.entity_id, e])));

describe("groupByRoom", () => {
	it("puts each entity in the room its name mentions", () => {
		const rooms = group([
			entity("light.lampe_salon"),
			entity("sensor.thermo_1_temperature", "19.2", {
				device_class: "temperature",
			}),
			entity("light.lampe_bureau"),
			entity("media_player.sejour", "playing"),
		]);

		expect(rooms.map((r) => r.key)).toEqual(["salon", "bureau", "media"]);
		expect(rooms[0]).toMatchObject({
			name: "Salon",
			subtitle: "Ambiance & chauffage",
			entityIds: ["light.lampe_salon"],
		});
	});

	it("ranks controllable tiles above sensors", () => {
		const rooms = group([
			entity("sensor.salon_temperature", "21", { device_class: "temperature" }),
			entity("light.lampe_salon"),
			entity("switch.salon_prise"),
			entity("light.salon_girlande"),
		]);

		// Round-robin: one tile per domain first, then the extras.
		expect(rooms[0].entityIds).toEqual([
			"light.lampe_salon",
			"switch.salon_prise",
			"sensor.salon_temperature",
			"light.salon_girlande",
		]);
	});

	it("keeps up to eight tiles, including the boiler and timers", () => {
		const rooms = group([
			entity("light.spot_buanderie"),
			entity("sensor.seche_linge", "idle", {
				friendly_name: "Buanderie Sèche-linge",
			}),
			entity("climate.buanderie_heating", "heat"),
			entity("water_heater.buanderie_hot_water", "eco", {
				friendly_name: "Ballon ECS",
			}),
			entity("timer.buanderie_boost", "active"),
			entity("script.buanderie_cycle", "off"),
			...Array.from({ length: 6 }, (_, i) =>
				entity(`light.buanderie_led_${i}`),
			),
		]);

		expect(rooms[0].entityIds).toHaveLength(8);
		expect(rooms[0].entityIds).toContain("water_heater.buanderie_hot_water");
		expect(rooms[0].entityIds).toContain("timer.buanderie_boost");
		expect(rooms[0].entityIds).toContain("script.buanderie_cycle");
		// The dryer's state sensor is a filler: the section is already full.
		expect(rooms[0].entityIds).not.toContain("sensor.seche_linge");
	});

	it("borrows a diagnostic tile when a section is thin", () => {
		const rooms = group([
			entity("light.buanderie_spot"),
			entity("sensor.seche_linge", "idle", {
				friendly_name: "Buanderie Sèche-linge",
			}),
		]);

		expect(rooms[0].entityIds).toEqual([
			"light.buanderie_spot",
			"sensor.seche_linge",
		]);
	});

	it("ignores unnamed, appliance and unroomed entities", () => {
		const rooms = group([
			entity("light.9c87b748_708725a4", "on", {
				friendly_name: "9c87b748-708725a4",
			}),
			entity("climate.cuisine_fridge", "cool"),
			entity("sensor.freebox_temperature", "42", {
				device_class: "temperature",
			}),
			entity("light.cuisine_plan"),
		]);

		expect(rooms).toHaveLength(1);
		expect(rooms[0]).toMatchObject({
			key: "cuisine",
			entityIds: ["light.cuisine_plan"],
		});
	});
});
