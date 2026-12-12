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

	it("ranks controllable tiles above sensors and caps the section", () => {
		const rooms = group([
			entity("sensor.salon_temperature", "21", { device_class: "temperature" }),
			entity("light.lampe_salon"),
			entity("switch.salon_prise"),
			entity("light.salon_girlande"),
			entity("light.salon_spot"),
			entity("light.salon_liseuse"),
		]);

		expect(rooms[0].entityIds).toHaveLength(4);
		expect(rooms[0].entityIds[0]).toBe("light.lampe_salon");
		expect(rooms[0].entityIds).not.toContain("sensor.salon_temperature");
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
