import type { CardConfig, CardType } from "@/lib/cardRegistry";
import type { MockEntityInit } from "./utils/mockHass";

const todayAt = (hour: number) => {
	const date = new Date();
	date.setHours(hour, 0, 0, 0);
	return date;
};

const calendarStart = todayAt(15);
const calendarEnd = new Date(calendarStart.getTime() + 3600_000);

/**
 * Entity set covering every domain the card registry can render, so a card is
 * never exercised through its "entity missing" fallback by accident.
 */
export const demoEntities: MockEntityInit[] = [
	{
		entity_id: "light.living_room",
		state: "on",
		attributes: {
			friendly_name: "Living Room",
			brightness: 180,
			supported_color_modes: ["brightness"],
			supported_features: 0,
		},
	},
	{
		entity_id: "switch.demo",
		state: "off",
		attributes: { friendly_name: "Demo Switch" },
	},
	{
		entity_id: "button.restart",
		state: "unknown",
		attributes: { friendly_name: "Restart" },
	},
	{
		entity_id: "climate.home",
		state: "heat",
		attributes: {
			friendly_name: "Home Climate",
			temperature: 21,
			current_temperature: 19.5,
			hvac_modes: ["heat", "off"],
			min_temp: 7,
			max_temp: 35,
			target_temp_step: 0.5,
		},
	},
	{
		entity_id: "fan.bedroom",
		state: "off",
		attributes: {
			friendly_name: "Bedroom Fan",
			percentage: 0,
			percentage_step: 25,
		},
	},
	{
		entity_id: "cover.living_blinds",
		state: "open",
		attributes: {
			friendly_name: "Living Blinds",
			current_position: 80,
			supported_features: 15,
		},
	},
	{
		entity_id: "sensor.temperature",
		state: "21.5",
		attributes: {
			friendly_name: "Temperature",
			unit_of_measurement: "°C",
			device_class: "temperature",
		},
	},
	{
		entity_id: "sensor.humidity",
		state: "58",
		attributes: {
			friendly_name: "Humidity",
			unit_of_measurement: "%",
			device_class: "humidity",
		},
	},
	{
		entity_id: "binary_sensor.front_door",
		state: "off",
		attributes: { friendly_name: "Front Door", device_class: "door" },
	},
	{
		entity_id: "number.target",
		state: "40",
		attributes: {
			friendly_name: "Target",
			min: 0,
			max: 100,
			step: 1,
			unit_of_measurement: "%",
		},
	},
	{
		entity_id: "select.mode",
		state: "Home",
		attributes: {
			friendly_name: "Mode",
			options: ["Home", "Away", "Night"],
		},
	},
	{
		entity_id: "lock.front_door",
		state: "locked",
		attributes: { friendly_name: "Front Door Lock" },
	},
	{
		entity_id: "lock.car",
		state: "locked",
		attributes: { friendly_name: "Demo Car" },
	},
	{
		entity_id: "media_player.tv",
		state: "playing",
		attributes: { friendly_name: "TV", media_title: "Evening News" },
	},
	{
		entity_id: "scene.movie",
		state: "unknown",
		attributes: { friendly_name: "Movie Night" },
	},
	{
		entity_id: "timer.kitchen",
		state: "idle",
		attributes: { friendly_name: "Kitchen Timer", duration: "0:05:00" },
	},
	{
		entity_id: "script.goodnight",
		state: "off",
		attributes: { friendly_name: "Goodnight" },
	},
	{
		entity_id: "weather.home",
		state: "sunny",
		attributes: {
			friendly_name: "Home Weather",
			temperature: 22,
			humidity: 60,
			wind_speed: 12,
			pressure: 1013,
			visibility: 10,
			supported_features: 0,
		},
	},
	{
		entity_id: "camera.front_door",
		state: "idle",
		attributes: {
			friendly_name: "Front Door",
			entity_picture: "http://demo.internal/poster.jpg",
		},
	},
	{
		entity_id: "calendar.home",
		state: "off",
		attributes: {
			friendly_name: "Home Calendar",
			events: [
				{
					summary: "Team Standup",
					start: calendarStart.toISOString(),
					end: calendarEnd.toISOString(),
					location: "Zoom",
				},
			],
		},
	},
	{
		entity_id: "calendar.empty",
		state: "off",
		attributes: { friendly_name: "Empty Calendar" },
	},
	{
		entity_id: "alarm_control_panel.home",
		state: "disarmed",
		attributes: { friendly_name: "Home Alarm", supported_features: 15 },
	},
	{
		entity_id: "vacuum.roborock",
		state: "docked",
		attributes: {
			friendly_name: "Roborock",
			battery_level: 90,
			supported_features: 0,
		},
	},
	{
		entity_id: "person.alice",
		state: "home",
		attributes: { friendly_name: "Alice" },
	},
	{
		entity_id: "person.bob",
		state: "not_home",
		attributes: { friendly_name: "Bob" },
	},
	{
		entity_id: "water_heater.ballon",
		state: "eco",
		attributes: {
			friendly_name: "Ballon ECS",
			current_temperature: 54,
			temperature: 55,
			min_temp: 30,
			max_temp: 70,
			operation_list: ["eco", "performance"],
			operation_mode: "eco",
		},
	},
	{
		entity_id: "sensor.ballon_temperature",
		state: "54.2",
		attributes: {
			friendly_name: "Ballon Température",
			unit_of_measurement: "°C",
			device_class: "temperature",
		},
	},
	{
		entity_id: "sensor.wallbox_power",
		state: "7420",
		attributes: {
			friendly_name: "Wallbox Power",
			unit_of_measurement: "W",
			device_class: "power",
		},
	},
	{
		entity_id: "sensor.wallbox_status",
		state: "charging",
		attributes: { friendly_name: "Wallbox Status" },
	},
	{
		entity_id: "switch.wallbox_charge",
		state: "on",
		attributes: { friendly_name: "Wallbox Charge" },
	},
	{
		entity_id: "sensor.refrigerateur_temperature",
		state: "4.2",
		attributes: {
			friendly_name: "Réfrigérateur",
			unit_of_measurement: "°C",
			device_class: "temperature",
		},
	},
	{
		entity_id: "binary_sensor.refrigerateur_porte",
		state: "off",
		attributes: { friendly_name: "Porte réfrigérateur", device_class: "door" },
	},
	{
		entity_id: "sensor.alice_last_changed",
		state: "2026-12-11T10:00:00Z",
		attributes: { friendly_name: "Alice dernier changement" },
	},
	{
		entity_id: "sensor.car_battery",
		state: "78",
		attributes: {
			friendly_name: "Car Battery",
			unit_of_measurement: "%",
			device_class: "battery",
		},
	},
];

const card = (type: CardType, rest: Partial<CardConfig>): CardConfig => ({
	id: `fixture-${type}`,
	type,
	entityId: "",
	size: "widget",
	...rest,
});

/**
 * One renderable configuration per registered tile type. Typed as a total
 * record so adding a `CardType` without a fixture fails `pnpm typecheck`.
 */
export const cardFixtureConfig: Record<CardType, CardConfig> = {
	alarm: card("alarm", {
		entityId: "alarm_control_panel.home",
		size: "control",
	}),
	area: card("area", {
		entityId: "light.living_room",
		entityIds: ["light.living_room", "switch.demo"],
		size: "feature",
	}),
	binary_sensor: card("binary_sensor", {
		entityId: "binary_sensor.front_door",
		size: "button",
	}),
	button: card("button", { entityId: "button.restart", size: "button" }),
	calendar: card("calendar", { entityId: "calendar.home", size: "feature" }),
	camera: card("camera", { entityId: "camera.front_door", size: "bigsquare" }),
	car: card("car", {
		entityId: "lock.car",
		relatedEntityIds: ["sensor.car_battery"],
		size: "bigsquare",
	}),
	climate: card("climate", { entityId: "climate.home", size: "control" }),
	cover: card("cover", {
		entityId: "cover.living_blinds",
		size: "control",
	}),
	entities: card("entities", {
		entityId: "light.living_room",
		entityIds: ["light.living_room", "switch.demo"],
		size: "feature",
	}),
	ev_charger: card("ev_charger", {
		entityId: "sensor.wallbox_status",
		relatedEntityIds: ["sensor.wallbox_power", "switch.wallbox_charge"],
		size: "button",
	}),
	family: card("family", {
		entityId: "person.alice",
		entityIds: ["person.alice", "person.bob"],
		size: "feature",
	}),
	fan: card("fan", { entityId: "fan.bedroom", size: "control" }),
	garbage_collection: card("garbage_collection", {
		entityId: "calendar.home",
		size: "feature",
	}),
	fridge: card("fridge", {
		entityId: "sensor.refrigerateur_temperature",
		relatedEntityIds: ["binary_sensor.refrigerateur_porte"],
		size: "button",
	}),
	gauge: card("gauge", { entityId: "sensor.temperature", size: "button" }),
	light: card("light", { entityId: "light.living_room", size: "control" }),
	lock: card("lock", { entityId: "lock.front_door", size: "button" }),
	media_player: card("media_player", {
		entityId: "media_player.tv",
		size: "feature",
	}),
	nest_hub: card("nest_hub", {
		entityId: "sensor.nesthub_timers",
		relatedEntityIds: ["media_player.cuisine"],
		size: "button",
	}),
	number: card("number", { entityId: "number.target", size: "button" }),
	person: card("person", {
		entityId: "person.alice",
		relatedEntityIds: ["sensor.alice_last_changed"],
		size: "button",
	}),
	picture: card("picture", {
		entityId: "light.living_room",
		size: "control",
	}),
	scene: card("scene", { entityId: "scene.movie", size: "button" }),
	select: card("select", { entityId: "select.mode", size: "button" }),
	sensor: card("sensor", { entityId: "sensor.temperature", size: "button" }),
	actions: card("actions", {
		entityIds: ["script.movie_time", "scene.good_night"],
		size: "feature",
	}),
	status_list: card("status_list", {
		entityIds: ["alarm_control_panel.home", "lock.front_door"],
		size: "feature",
	}),
	switch: card("switch", { entityId: "switch.demo", size: "button" }),
	time: card("time", { entityId: "time", size: "feature" }),
	timer: card("timer", { entityId: "timer.kitchen", size: "control" }),
	trigger: card("trigger", {
		entityId: "script.goodnight",
		size: "button",
	}),
	vacuum: card("vacuum", { entityId: "vacuum.roborock", size: "control" }),
	water_heater: card("water_heater", {
		entityId: "water_heater.ballon",
		relatedEntityIds: ["sensor.ballon_temperature"],
		size: "button",
	}),
	weather: card("weather", { entityId: "weather.home", size: "feature" }),
};
