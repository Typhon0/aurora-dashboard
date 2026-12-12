import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import { buildDashboardFromEntities } from "@/lib/dashboardBuilder";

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
	it("maps each domain to its card type", () => {
		const cards = build([
			entity("weather.home"),
			entity("alarm_control_panel.home", "disarmed"),
			entity("person.alice", "home"),
			entity("person.bob", "home"),
			entity("light.kitchen", "on", { friendly_name: "Kitchen" }),
			entity("climate.living_room", "heat"),
			entity("media_player.tv", "playing"),
			entity("cover.shutter", "open"),
			entity("lock.front_door", "locked"),
			entity("camera.garden"),
			entity("scene.movie", "scening"),
			entity("calendar.home"),
		]);
		const types = cards.map((c) => c.type);
		expect(types).toEqual(
			expect.arrayContaining([
				"time",
				"weather",
				"alarm",
				"family",
				"light",
				"climate",
				"media_player",
				"cover",
				"lock",
				"camera",
				"scene",
				"calendar",
			]),
		);
		const family = cards.find((c) => c.type === "family");
		expect(family?.entityIds).toEqual(["person.alice", "person.bob"]);
		expect(cards.find((c) => c.type === "light")).toMatchObject({
			entityId: "light.kitchen",
			title: "Kitchen",
		});
	});

	it("caps noisy domains and keeps ids unique", () => {
		const lights = Array.from({ length: 12 }, (_, i) =>
			entity(`light.lamp_${i}`),
		);
		const cards = build(lights);
		const lightCards = cards.filter((c) => c.type === "light");
		expect(lightCards).toHaveLength(5);
		expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
	});

	it("picks numeric sensors by device class and ignores the rest", () => {
		const cards = build([
			entity("sensor.temperature", "21.5", {
				device_class: "temperature",
				unit_of_measurement: "°C",
			}),
			entity("sensor.humidity", "48", {
				device_class: "humidity",
				unit_of_measurement: "%",
			}),
			entity("sensor.power", "312", {
				device_class: "power",
				unit_of_measurement: "W",
			}),
			entity("sensor.text_status", "idle"),
		]);
		const sensors = cards.filter((c) => c.type === "sensor");
		expect(sensors.map((c) => c.entityId)).toEqual([
			"sensor.temperature",
			"sensor.humidity",
			"sensor.power",
		]);
	});

	it("prefers door, smoke and motion binary sensors", () => {
		const cards = build([
			entity("binary_sensor.front_door", "off", { device_class: "door" }),
			entity("binary_sensor.window", "on", { device_class: "window" }),
			entity("binary_sensor.motion", "off", { device_class: "motion" }),
			entity("binary_sensor.update", "on", { device_class: "update" }),
		]);
		const types = cards.filter((c) => c.type === "binary_sensor");
		expect(types.map((c) => c.entityId)).toEqual([
			"binary_sensor.front_door",
			"binary_sensor.motion",
			"binary_sensor.window",
		]);
	});

	it("drops auto-generated names", () => {
		const cards = build([
			entity("media_player.9c87b748_708725a4", "idle"),
			entity("media_player.sejour", "off"),
			entity("scene.buanderie_led_0_scene_0", "scening", {
				friendly_name: "buanderie_led Scene 0",
			}),
			entity("scene.movie", "scening"),
		]);
		expect(cards.map((c) => c.entityId)).toEqual([
			"time",
			"media_player.sejour",
			"scene.movie",
		]);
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
		expect(cards.filter((c) => c.type === "cover")).toHaveLength(0);
		expect(cards.find((c) => c.type === "lock")?.entityId).toBe(
			"lock.front_door",
		);
	});

	it("never exceeds the card budget and still returns the clock", () => {
		const many = Array.from({ length: 200 }, (_, i) =>
			entity(`light.lamp_${i}`),
		);
		const cards = build(many);
		expect(cards.length).toBeLessThanOrEqual(28);
		expect(cards[0].type).toBe("time");
	});
});
