import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import {
	buildDashboardFromEntities,
	buildFirstRunDashboard,
	buildRoomWallDashboard,
	rebuildRoomSectionFromEntities,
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

	it("links a room's own heating schedule and target to its section", () => {
		const cards = build([
			entity("light.lampe_salon"),
			entity("schedule.salon_heating", "on"),
			entity("sensor.salon_temperature", "20.5", {
				device_class: "temperature",
				unit_of_measurement: "°C",
			}),
			entity("light.lampe_bureau"),
			entity("schedule.bureau_heating", "off"),
		]);

		expect(cards.find((card) => card.title === "Salon")).toMatchObject({
			statusEntityId: "schedule.salon_heating",
			targetEntityId: "sensor.salon_temperature",
		});
		// The office schedule drives no target, and never leaks into the salon.
		expect(cards.find((card) => card.title === "Bureau")).toMatchObject({
			statusEntityId: "schedule.bureau_heating",
		});
		expect(
			cards.find((card) => card.title === "Bureau")?.targetEntityId,
		).toBeUndefined();
	});

	it("parks a vehicle in the room its entities name", () => {
		const cards = build([
			entity("sensor.wallbox_power", "7.4", { device_class: "power" }),
			entity("switch.wallbox_charge", "on"),
			entity("lock.tesla_model_3_lock", "locked"),
			entity("cover.tesla_model_3_cover", "closed"),
			entity("climate.tesla_model_3_climate", "off"),
			entity("sensor.tesla_model_3_battery", "72"),
			entity("light.cuisine_spot"),
		]);

		const room = cards.find((card) => card.roomKey === "energie");
		expect(room?.cellSpecs?.["lock.tesla_model_3_lock"]).toMatchObject({
			kind: "vehicle_cell",
			entityId: "lock.tesla_model_3_lock",
		});
		expect(
			room?.cellSpecs?.["lock.tesla_model_3_lock"]?.secondaryEntityIds,
		).toEqual(expect.arrayContaining(["sensor.tesla_model_3_battery"]));
		// The car is already on the wall, in its room: a second card would show
		// the same vehicle twice.
		expect(cards.some((card) => card.type === "car")).toBe(false);
	});

	it("keeps the standalone car card when the vehicle names no room", () => {
		const cards = build([
			entity("lock.car_lock", "locked"),
			entity("cover.car_cover", "closed"),
			entity("climate.car_climate", "off"),
			entity("light.cuisine_spot"),
		]);

		expect(cards.some((card) => card.type === "car")).toBe(true);
	});

	it("resolves the cells of a room section before it is stored", () => {
		const cards = build([
			entity("water_heater.buanderie_hot_water", "eco", {
				friendly_name: "Buanderie Ballon",
				current_temperature: 54,
			}),
			entity("sensor.buanderie_hot_water_dhw_storage_temperature", "54.2", {
				friendly_name: "Buanderie Sonde",
				device_class: "temperature",
			}),
			entity("light.buanderie_spot"),
		]);

		const room = cards.find((card) => card.type === "area");
		expect(room?.roomKey).toBe("buanderie");
		expect(room?.cellSpecs?.["water_heater.buanderie_hot_water"]).toMatchObject(
			{
				kind: "water_heater",
				temperatureSensorId:
					"sensor.buanderie_hot_water_dhw_storage_temperature",
			},
		);
	});
});

describe("rebuildRoomSectionFromEntities", () => {
	const cuisine = () =>
		Object.fromEntries(
			[
				entity("sensor.cuisine_timers", "unavailable", {
					friendly_name: "Cuisine Timers",
					next_timer_status: "none",
				}),
				entity("media_player.cuisine", "idle", {
					friendly_name: "Cuisine",
				}),
			].map((item) => [item.entity_id, item]),
		);

	it("re-reads the room's entities and its smart-display cell from HA", () => {
		const rebuilt = rebuildRoomSectionFromEntities("cuisine", cuisine());

		expect(rebuilt).not.toBeNull();
		expect(rebuilt?.entityId).toBe("sensor.cuisine_timers");
		expect(rebuilt?.entityIds).toEqual(["sensor.cuisine_timers"]);
		// The display is resolved with its partners, not as a bare sensor tile:
		// the kitchen speaker it drives comes from the same store.
		expect(rebuilt?.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			entityId: "sensor.cuisine_timers",
			timersEntityId: "sensor.cuisine_timers",
			mediaPlayerEntityId: "media_player.cuisine",
		});
	});

	it("returns null for a room the store no longer exposes", () => {
		expect(rebuildRoomSectionFromEntities("buanderie", cuisine())).toBeNull();
	});

	it("keeps a vehicle in the room its entities name", () => {
		const rebuilt = rebuildRoomSectionFromEntities(
			"energie",
			Object.fromEntries(
				[
					// The room needs one of its own entities: vehicle readings
					// never form a room bucket on their own.
					entity("sensor.wallbox_power", "7.4", { device_class: "power" }),
					entity("switch.wallbox_charge", "on"),
					entity("lock.tesla_model_3_lock", "locked"),
					entity("cover.tesla_model_3_cover", "closed"),
					entity("climate.tesla_model_3_climate", "off"),
					entity("sensor.tesla_model_3_battery", "72"),
					entity("light.cuisine_spot", "on"),
				].map((item) => [item.entity_id, item]),
			),
		);

		expect(rebuilt?.cellSpecs?.["lock.tesla_model_3_lock"]).toMatchObject({
			kind: "vehicle_cell",
			entityId: "lock.tesla_model_3_lock",
		});
	});
});
