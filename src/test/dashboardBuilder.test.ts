import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import {
	buildDashboardFromEntities,
	buildFirstRunDashboard,
	buildRoomWallDashboard,
} from "@/lib/dashboardBuilder";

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

const build = (entities: HassEntity[]) =>
	buildDashboardFromEntities(
		Object.fromEntries(entities.map((e) => [e.entity_id, e])),
	);

describe("buildDashboardFromEntities", () => {
	it("builds one room section per recognisable room", () => {
		const cards = build([
			entity("weather.home"),
			entity("alarm_control_panel.home", "disarmed"),
			entity("lock.front_door", "locked"),
			entity("light.lampe_salon"),
			entity("light.lampe_bureau"),
			entity("sensor.cuisine_temperature", "21.5", {
				device_class: "temperature",
			}),
		]);

		expect(cards[0].type).toBe("time");

		const rooms = cards.filter((c) => c.type === "area");
		expect(rooms.map((c) => c.title)).toEqual(["Salon", "Bureau", "Cuisine"]);
		expect(rooms[0]).toMatchObject({
			subtitle: "Ambiance & chauffage",
			size: "tall",
		});
		expect(rooms[0].entityIds).toEqual(["light.lampe_salon"]);

		const types = cards.map((c) => c.type);
		expect(types).toEqual(expect.arrayContaining(["weather", "alarm", "lock"]));
	});

	it("keeps a vehicle's parts on one car card", () => {
		const cards = build([
			entity("lock.model_3_lock", "locked"),
			entity("cover.model_3_trunk", "closed"),
			entity("climate.model_3_climate", "off"),
			entity("switch.model_3_charge", "off"),
			entity("lock.front_door", "locked"),
		]);
		const car = cards.find((c) => c.type === "car");
		expect(car).toMatchObject({ entityId: "lock.model_3_lock" });
		expect(car?.relatedEntityIds).toEqual([
			"climate.model_3_climate",
			"cover.model_3_trunk",
			"switch.model_3_charge",
		]);
		expect(cards.find((c) => c.type === "lock")?.entityId).toBe(
			"lock.front_door",
		);
	});

	it("falls back to appliance cards when no room is recognisable", () => {
		const cards = build([
			entity("light.lamp_a"),
			entity("climate.boiler", "heat"),
			entity("sensor.thermo", "21.5", { device_class: "temperature" }),
			entity("camera.gate"),
		]);

		const types = cards.map((c) => c.type);
		expect(types).toContain("light");
		expect(types).toContain("climate");
		expect(types).toContain("sensor");
		expect(types).not.toContain("area");
	});

	it("drops auto-generated names", () => {
		const cards = build([
			entity("media_player.9c87b748_708725a4", "idle"),
			entity("media_player.stereo", "off"),
			entity("scene.buanderie_led_0_scene_0", "scening", {
				friendly_name: "buanderie_led Scene 0",
			}),
			entity("scene.movie", "scening"),
		]);
		expect(cards.map((c) => c.entityId)).toEqual([
			"time",
			"media_player.stereo",
			"scene.movie",
		]);
	});

	it("never exceeds the card budget and keeps ids unique", () => {
		const many = Array.from({ length: 200 }, (_, i) =>
			entity(`light.salon_lamp_${i}`),
		);
		const cards = build(many);
		expect(cards.length).toBeLessThanOrEqual(28);
		expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
		expect(cards[0].type).toBe("time");
	});
});

describe("buildRoomWallDashboard", () => {
	const wall = () =>
		buildRoomWallDashboard(
			Object.fromEntries(
				[
					entity("weather.home"),
					entity("light.lampe_salon"),
					entity("light.lampe_bureau"),
					entity("sensor.cuisine_temperature", "21.5", {
						device_class: "temperature",
					}),
					entity("light.lampe_chambre"),
					entity("light.lampe_buanderie"),
					entity("light.lampe_sejour"),
					entity("switch.prise_tesla", "off"),
					entity("person.emma", "home"),
				].map((item) => [item.entity_id, item]),
			),
		);

	it("fills the 8-column wall with eight 2×3 room cards", () => {
		const cards = wall();

		expect(cards.map((card) => card.type)).toEqual(
			Array.from({ length: 8 }, () => "area"),
		);
		expect(cards.every((card) => card.size === "tall")).toBe(true);
		expect(cards.map((card) => card.title)).toEqual([
			"Salon",
			"Bureau",
			"Cuisine",
			"Chambre",
			"Buanderie",
			"Média",
			"Énergie",
			"Maison",
		]);
	});

	it("leaves the non-room cards to the full dashboard preset", () => {
		const types = wall().map((card) => card.type);
		expect(types).not.toContain("time");
		expect(types).not.toContain("weather");
	});
});

describe("buildFirstRunDashboard", () => {
	it("opens on the room wall when the home names its rooms", () => {
		const cards = buildFirstRunDashboard({
			"light.lampe_salon": entity("light.lampe_salon"),
			"light.lampe_bureau": entity("light.lampe_bureau"),
			"weather.home": entity("weather.home"),
		});

		expect(cards.map((card) => card.type)).toEqual(["area", "area"]);
	});

	it("falls back to the domain dashboard when no room is recognisable", () => {
		const cards = buildFirstRunDashboard({
			"light.lamp_a": entity("light.lamp_a"),
			"climate.boiler": entity("climate.boiler", "heat"),
			"camera.gate": entity("camera.gate"),
		});

		expect(cards.length).toBeGreaterThan(0);
		expect(cards.map((card) => card.type)).not.toContain("area");
		expect(cards[0].type).toBe("time");
	});
});
