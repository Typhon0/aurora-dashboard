import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import { groupByRoom, heatingLinkFor } from "@/lib/rooms";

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

	it("drops dead placeholders when the room has live entities", () => {
		const rooms = group([
			entity("light.lampe_salon"),
			entity("sensor.salon_artwork", "unknown", {
				friendly_name: "Séjour Artwork",
			}),
			entity("sensor.salon_temperature", "21.4", {
				friendly_name: "Séjour Température",
				device_class: "temperature",
			}),
		]);

		expect(rooms[0].entityIds).toContain("light.lampe_salon");
		expect(rooms[0].entityIds).toContain("sensor.salon_temperature");
		expect(rooms[0].entityIds).not.toContain("sensor.salon_artwork");
	});

	it("keeps the dead placeholders of a room that has nothing else", () => {
		const rooms = group([
			entity("sensor.salon_artwork", "unavailable", {
				friendly_name: "Séjour Artwork",
			}),
		]);

		expect(rooms[0].entityIds).toEqual(["sensor.salon_artwork"]);
	});

	it("ignores configuration knobs that only live in an integration menu", () => {
		const rooms = group([
			entity("light.lampe_salon"),
			entity("select.lampe_power_on_behavior", "on", {
				friendly_name: "Power-on behavior",
			}),
			entity("select.salon_conditional_media", "off", {
				friendly_name: "Conditional media",
			}),
			entity("switch.refrigerateur_eco_friendly", "on", {
				friendly_name: "Cuisine Eco friendly",
			}),
		]);

		const ids = rooms.flatMap((room) => room.entityIds);
		expect(ids).toContain("light.lampe_salon");
		expect(ids).not.toContain("select.lampe_power_on_behavior");
		expect(ids).not.toContain("select.salon_conditional_media");
		expect(ids).not.toContain("switch.refrigerateur_eco_friendly");
	});

	it("caps one appliance's readings so the room keeps room for others", () => {
		const rooms = group([
			entity("light.cuisine_plafond"),
			entity("binary_sensor.refrigerateur_porte", "off", {
				friendly_name: "Cuisine Réfrigérateur porte",
				device_class: "door",
			}),
			entity("sensor.refrigerateur_temperature", "4", {
				friendly_name: "Cuisine Réfrigérateur température",
				device_class: "temperature",
			}),
			entity("sensor.refrigerateur_humidity", "60", {
				friendly_name: "Cuisine Réfrigérateur humidité",
				device_class: "humidity",
			}),
		]);

		const readings = rooms[0].entityIds.filter((id) =>
			id.includes("refrigerateur"),
		);
		expect(readings).toHaveLength(2);
		expect(rooms[0].entityIds).toContain("light.cuisine_plafond");
	});

	it("ignores underscore configuration knobs and kiosk tablet sensors", () => {
		const rooms = group([
			entity("media_player.sejour", "idle"),
			entity("select.conditional_media", "Spotify", {
				friendly_name: "CONDITIONAL_MEDIA",
			}),
			entity("switch.wallbox", "on", { friendly_name: "Wallbox" }),
			entity("sensor.kiosk_tablet_charge", "85", {
				friendly_name: "KioskTablet Charge",
			}),
		]);

		const ids = rooms.flatMap((room) => room.entityIds);
		expect(ids).not.toContain("select.conditional_media");
		expect(ids).not.toContain("sensor.kiosk_tablet_charge");
	});

	it("drops automation helpers and hub diagnostics", () => {
		const rooms = group([
			entity("light.lampe_cuisine"),
			entity("switch.salon_pause_aeration", "off", {
				friendly_name: "Pause Aération",
			}),
			entity("number.cuisine_alarm_volume", "35", {
				friendly_name: "Cuisine Alarm volume",
			}),
			entity("sensor.cuisine_device", "on", {
				friendly_name: "Cuisine Device",
			}),
			entity("sensor.ve_cout_session_recharge", "1.65", {
				friendly_name: "VE Coût Session Recharge",
			}),
		]);

		expect(rooms.flatMap((room) => room.entityIds)).toEqual([
			"light.lampe_cuisine",
		]);
	});

	it("keeps an idle hub timer sensor in its room", () => {
		// Google Home publishes `unavailable` while no timer runs; the hub is
		// idle, not offline, so it stays next to the fridge instead of being
		// read as a dead placeholder or as a diagnostic filler.
		const rooms = group([
			entity("light.cuisine_plafond"),
			entity("sensor.refrigerateur_temperature", "4", {
				device_class: "temperature",
			}),
			entity("sensor.cuisine_timers", "unavailable", {
				next_timer_status: "none",
			}),
			entity("sensor.cuisine_alarms", "unavailable", {
				next_alarm_status: "none",
			}),
		]);

		const cuisine = rooms.find((room) => room.key === "cuisine");
		expect(cuisine?.entityIds).toContain("sensor.cuisine_timers");
		expect(cuisine?.entityIds).toContain("sensor.cuisine_alarms");
	});

	it("collects every media player into the media section", () => {
		const rooms = group([
			entity("media_player.sejour", "off", { friendly_name: "Séjour" }),
			entity("media_player.cuisine", "idle", {
				friendly_name: "Enceinte Cuisine",
			}),
			entity("media_player.spotify", "idle", { friendly_name: "Spotify" }),
			entity("media_player.samsung_qn90aa_75_tv", "idle", {
				friendly_name: "TV Salon",
			}),
			entity("media_player.9c87b748_708725a4", "unavailable", {
				friendly_name: "9c87b748-708725a4",
			}),
		]);

		expect(rooms.map((room) => room.key)).toEqual(["media"]);
		expect(rooms[0].entityIds).toEqual([
			"media_player.cuisine",
			"media_player.samsung_qn90aa_75_tv",
			"media_player.sejour",
			"media_player.spotify",
		]);
	});

	it("routes a PC session sensor to the office it runs in", () => {
		const rooms = group([
			entity("light.lampe_bureau"),
			entity("sensor.pc_loic_loggeduser", "Loic", {
				friendly_name: "PC-LOIC loggeduser",
			}),
			entity("sensor.eva_loggeduser", "Eva", {
				friendly_name: "EVA loggeduser",
			}),
		]);

		expect(rooms.map((room) => room.key)).toEqual(["bureau"]);
		expect(rooms[0].entityIds).toContain("sensor.pc_loic_loggeduser");
		expect(rooms[0].entityIds).toContain("sensor.eva_loggeduser");
	});

	it("keeps the face of the appliance, not its freezer probe", () => {
		const rooms = group([
			entity("binary_sensor.refrigerateur_door_open", "off", {
				friendly_name: "RÉFRIGÉRATEUR Door open",
				device_class: "door",
			}),
			entity("sensor.refrigerateur_freezer_temp", "-18", {
				friendly_name: "RÉFRIGÉRATEUR Freezer temp",
				device_class: "temperature",
			}),
			entity("sensor.refrigerateur_fridge_temp", "7", {
				friendly_name: "RÉFRIGÉRATEUR Fridge temp",
				device_class: "temperature",
			}),
		]);

		expect(rooms[0].key).toBe("cuisine");
		expect(rooms[0].entityIds).toEqual([
			"binary_sensor.refrigerateur_door_open",
			"sensor.refrigerateur_fridge_temp",
		]);
	});

	it("leaves a car's own readings to its car cell", () => {
		const rooms = group([
			entity("sensor.wallbox_status", "ready", {
				friendly_name: "Wallbox status",
			}),
			entity("lock.tesla_model_3_highland_lock", "locked"),
			entity("cover.tesla_model_3_highland_trunk", "closed"),
			entity("climate.tesla_model_3_highland_climate", "off"),
			entity("sensor.ve_autonomie_tesla", "285", {
				friendly_name: "VE Autonomie Tesla",
			}),
		]);

		const energie = rooms.find((room) => room.key === "energie");
		expect(energie?.entityIds).toContain("sensor.wallbox_status");
		expect(energie?.entityIds).not.toContain("sensor.ve_autonomie_tesla");
	});

	it("never emits a heating link for non-heating rooms or unknown targets", () => {
		const entities = Object.fromEntries(
			[
				entity("sensor.wallbox_temp", "unknown", {
					device_class: "temperature",
					friendly_name: "Wallbox Temp",
				}),
				entity("schedule.salon", "on"),
				entity("sensor.salon_temp", "19.5", {
					device_class: "temperature",
				}),
			].map((e) => [e.entity_id, e]),
		);

		expect(heatingLinkFor(entities, "energie")).toEqual({});
		expect(heatingLinkFor(entities, "salon")).toEqual({
			statusEntityId: "schedule.salon",
			targetEntityId: "sensor.salon_temp",
		});
	});
});
