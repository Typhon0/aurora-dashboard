import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { AuroraClimateCard } from "@/components/aurora/AuroraClimateCard";
import { AuroraFridgeCard } from "@/components/aurora/AuroraFridgeCard";
import { AuroraLightCard } from "@/components/aurora/AuroraLightCard";
import { AuroraMediaPlayerCard } from "@/components/aurora/AuroraMediaPlayerCard";
import { AuroraNestHubCard } from "@/components/aurora/AuroraNestHubCard";
import { AuroraPersonCard } from "@/components/aurora/AuroraPersonCard";
import { AuroraSensorCard } from "@/components/aurora/AuroraSensorCard";
import { RoomEntityCell } from "@/lib/domainCards";
import { specForStandaloneCard } from "@/lib/roomCellSpecs";
import { resolveHaAssetUrl } from "@/lib/runtimeConfig";
import { renderAurora } from "./utils/renderAurora";

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const fridge = [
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
		attributes: { friendly_name: "Porte frigo", device_class: "door" },
	},
	{
		entity_id: "switch.refrigerateur_eco",
		state: "off",
		attributes: { friendly_name: "Éco frigo" },
	},
];

describe("AuroraFridgeCard", () => {
	it("shows the probe and a closed door", () => {
		renderAurora(
			<AuroraFridgeCard
				entityId={"sensor.refrigerateur_temperature" as never}
				doorEntityId={"binary_sensor.refrigerateur_porte" as never}
			/>,
			{ entities: fridge, resetEntities: true },
		);

		expect(screen.getByText("Réfrigérateur")).toBeInTheDocument();
		expect(screen.getByText("4.2°C")).toBeInTheDocument();
		expect(screen.getByText("Fermé • Normal")).toBeInTheDocument();
	});

	it("raises the door warning", () => {
		renderAurora(
			<AuroraFridgeCard
				entityId={"sensor.refrigerateur_temperature" as never}
				doorEntityId={"binary_sensor.refrigerateur_porte" as never}
			/>,
			{
				entities: fridge.map((item) =>
					item.entity_id === "binary_sensor.refrigerateur_porte"
						? { ...item, state: "on" }
						: item,
				),
				resetEntities: true,
			},
		);

		expect(screen.getByText("Porte ouverte !")).toBeInTheDocument();
	});

	it("shows the eco mode when the switch is on", () => {
		renderAurora(
			<AuroraFridgeCard
				entityId={"sensor.refrigerateur_temperature" as never}
				doorEntityId={"binary_sensor.refrigerateur_porte" as never}
				ecoSwitchEntityId={"switch.refrigerateur_eco" as never}
			/>,
			{
				entities: fridge.map((item) =>
					item.entity_id === "switch.refrigerateur_eco"
						? { ...item, state: "on" }
						: item,
				),
				resetEntities: true,
			},
		);

		expect(screen.getByText("Mode Éco")).toBeInTheDocument();
	});

	it("says Normal for an appliance with no door and no eco mode", () => {
		renderAurora(
			<AuroraFridgeCard
				entityId={"sensor.refrigerateur_temperature" as never}
			/>,
			{ entities: fridge, resetEntities: true },
		);

		expect(screen.getByText("Normal")).toBeInTheDocument();
	});

	it("takes a door contact as its primary entity", () => {
		renderAurora(
			<AuroraFridgeCard
				entityId={"binary_sensor.refrigerateur_porte" as never}
				temperatureEntityId={"sensor.refrigerateur_temperature" as never}
			/>,
			{
				entities: fridge.map((item) =>
					item.entity_id === "binary_sensor.refrigerateur_porte"
						? { ...item, state: "on" }
						: item,
				),
				resetEntities: true,
			},
		);

		expect(screen.getByText("Porte ouverte !")).toBeInTheDocument();
		expect(screen.getByText("4.2°C")).toBeInTheDocument();
	});

	it("toggles the eco mode from the inspector", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraFridgeCard
				entityId={"sensor.refrigerateur_temperature" as never}
				ecoSwitchEntityId={"switch.refrigerateur_eco" as never}
			/>,
			{ entities: fridge, resetEntities: true, onCallService },
		);

		fireEvent.click(screen.getByText("Réfrigérateur"));
		fireEvent.click(
			screen.getByRole("button", { name: "Activer le mode Éco" }),
		);

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "switch",
					service: "toggle",
					target: "switch.refrigerateur_eco",
				}),
			),
		);
	});
});

describe("AuroraPersonCard", () => {
	const threeHoursAgo = new Date(Date.now() - 3 * 3600_000).toISOString();

	const people = [
		{
			entity_id: "person.emma",
			state: "home",
			attributes: { friendly_name: "Emma", entity_picture: "/emma.jpg" },
		},
		{
			entity_id: "sensor.emma_last_changed",
			// The state is when Emma last changed; `last_changed` is when Home
			// Assistant last reloaded the sensor. Only the state is meaningful.
			state: threeHoursAgo,
			last_changed: new Date().toISOString(),
			attributes: { friendly_name: "Emma dernier changement" },
		},
		{
			entity_id: "person.zoe",
			state: "not_home",
			attributes: { friendly_name: "Zoé" },
		},
		{
			entity_id: "device_tracker.emma_phone",
			state: "home",
			attributes: {
				friendly_name: "Téléphone Emma",
				latitude: 48.85,
				longitude: 2.35,
				battery_level: 62,
				zone: "Maison",
			},
		},
	];

	it("shows the photo and the time since the last change", () => {
		renderAurora(
			<AuroraPersonCard
				entityId={"person.emma" as never}
				lastChangedEntityId={"sensor.emma_last_changed" as never}
			/>,
			{ entities: people, resetEntities: true },
		);

		expect(screen.getByRole("img", { name: "Emma" })).toHaveAttribute(
			"src",
			"/emma.jpg",
		);
		expect(screen.getByText("Présent")).toBeInTheDocument();
		expect(screen.getByText("3h")).toBeInTheDocument();
	});

	it("falls back to a monogram when the photo fails", () => {
		renderAurora(<AuroraPersonCard entityId={"person.emma" as never} />, {
			entities: people,
			resetEntities: true,
		});

		fireEvent.error(screen.getByRole("img", { name: "Emma" }));

		expect(screen.queryByRole("img", { name: "Emma" })).toBeNull();
		expect(screen.getByText("E")).toBeInTheDocument();
	});

	it("uses the feminine wording when asked to", () => {
		renderAurora(
			<AuroraPersonCard entityId={"person.zoe" as never} gender="f" />,
			{ entities: people, resetEntities: true },
		);

		expect(screen.getByText("Absente")).toBeInTheDocument();
		expect(screen.getByText("Z")).toBeInTheDocument();
	});

	it("opens a map dialog with the tracker data", () => {
		renderAurora(
			<AuroraPersonCard
				entityId={"person.emma" as never}
				trackerEntityId={"device_tracker.emma_phone" as never}
				gender="f"
			/>,
			{ entities: people, resetEntities: true },
		);

		fireEvent.click(screen.getByText("Emma"));

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByText("Présente")).toBeInTheDocument();
		expect(screen.getByText("Maison")).toBeInTheDocument();
		expect(screen.getByText("62%")).toBeInTheDocument();
	});

	it("says the position is unknown without coordinates", () => {
		renderAurora(<AuroraPersonCard entityId={"person.emma" as never} />, {
			entities: people,
			resetEntities: true,
		});

		fireEvent.click(screen.getByText("Emma"));

		expect(screen.getByText("Position inconnue")).toBeInTheDocument();
	});
});

describe("AuroraLightCard with a group", () => {
	const lights = [
		{
			entity_id: "light.lampe_bureau_gauche",
			state: "on",
			attributes: { friendly_name: "Lampe gauche", brightness: 200 },
		},
		{
			entity_id: "light.lampe_bureau_droite",
			state: "off",
			attributes: { friendly_name: "Lampe droite" },
		},
	];

	it("is on as soon as one light of the group is on", () => {
		renderAurora(
			<AuroraLightCard
				entityId={"light.lampe_bureau_gauche" as never}
				groupEntityIds={
					["light.lampe_bureau_gauche", "light.lampe_bureau_droite"] as never
				}
				titleOverride="Bureau"
			/>,
			{ entities: lights, resetEntities: true },
		);

		expect(screen.getByText("Bureau")).toBeInTheDocument();
		expect(screen.getByText("Allumé")).toBeInTheDocument();
	});

	it("toggles every light of the group", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraLightCard
				entityId={"light.lampe_bureau_gauche" as never}
				groupEntityIds={
					["light.lampe_bureau_gauche", "light.lampe_bureau_droite"] as never
				}
			/>,
			{ entities: lights, resetEntities: true, onCallService },
		);

		const card = screen.getByText("Lampe gauche");
		fireEvent.pointerDown(card);
		fireEvent.pointerUp(card);

		await waitFor(() =>
			expect(
				onCallService.mock.calls.filter(
					(call) => call[0]?.service === "toggle",
				),
			).toHaveLength(2),
		);
		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "light",
				service: "toggle",
				target: "light.lampe_bureau_gauche",
			}),
		);
		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "light",
				service: "toggle",
				target: "light.lampe_bureau_droite",
			}),
		);
	});
});

describe("AuroraSensorCard options", () => {
	const sensor = [
		{
			entity_id: "sensor.salon_temperature",
			state: "19.4",
			attributes: {
				friendly_name: "Température",
				unit_of_measurement: "°C",
				device_class: "temperature",
			},
		},
		{
			entity_id: "schedule.salon_heating",
			state: "on",
			attributes: { friendly_name: "Planning salon" },
		},
		{
			entity_id: "sensor.nesthub_timers",
			state: "2",
			attributes: { friendly_name: "Minuteurs affiche" },
		},
		{
			entity_id: "media_player.cuisine",
			state: "idle",
			attributes: { friendly_name: "Cuisine" },
		},
		{
			entity_id: "sensor.pc_bureau_loggeduser",
			state: "loic",
			attributes: { friendly_name: "PC bureau" },
		},
		{
			entity_id: "lock.bureau_door",
			state: "locked",
			attributes: { friendly_name: "Porte bureau" },
		},
		{
			entity_id: "script.home_leave",
			state: "off",
			attributes: { friendly_name: "Quitter la maison" },
		},
	];

	it("prints the schedule line", () => {
		renderAurora(
			<AuroraSensorCard
				entityId={"sensor.salon_temperature" as never}
				scheduleEntityId={"schedule.salon_heating" as never}
			/>,
			{ entities: sensor, resetEntities: true },
		);

		expect(screen.getByText("Planning actif")).toBeInTheDocument();
	});

	it("prints the eco schedule when the schedule is off", () => {
		renderAurora(
			<AuroraSensorCard
				entityId={"sensor.salon_temperature" as never}
				scheduleEntityId={"schedule.salon_heating" as never}
			/>,
			{
				entities: sensor.map((item) =>
					item.entity_id === "schedule.salon_heating"
						? { ...item, state: "off" }
						: item,
				),
				resetEntities: true,
			},
		);

		expect(screen.getByText("Planning éco")).toBeInTheDocument();
	});

	it("uses the configured wording for an integration state", () => {
		renderAurora(
			<AuroraSensorCard
				entityId={"sensor.salon_temperature" as never}
				unavailableLabel="Aucun"
			/>,
			{
				entities: [
					{
						...sensor[0],
						state: "unavailable",
						attributes: { friendly_name: "Température" },
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Aucun")).toBeInTheDocument();
	});

	it("uses its title override", () => {
		renderAurora(
			<AuroraSensorCard
				entityId={"sensor.salon_temperature" as never}
				titleOverride="Séjour"
			/>,
			{ entities: sensor, resetEntities: true },
		);

		expect(screen.getByText("Séjour")).toBeInTheDocument();
	});

	it("drives the target entity instead of opening its history", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraSensorCard
				entityId={"sensor.nesthub_timers" as never}
				tapTargetEntityId={"media_player.cuisine" as never}
			/>,
			{ entities: sensor, resetEntities: true, onCallService },
		);

		fireEvent.click(screen.getByText("Minuteurs affiche"));

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Lecture" }));

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "media_player",
					service: "mediaPlay",
					target: "media_player.cuisine",
				}),
			),
		);
	});

	it("offers the lock and the leave script of a session sensor", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraSensorCard
				entityId={"sensor.pc_bureau_loggeduser" as never}
				lockEntityId={"lock.bureau_door" as never}
				leaveScriptEntityId={"script.home_leave" as never}
			/>,
			{ entities: sensor, resetEntities: true, onCallService },
		);

		fireEvent.click(screen.getByText("PC bureau"));
		expect(
			screen.getByRole("button", { name: "Déverrouiller" }),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Déverrouiller" }));
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "lock",
					service: "unlock",
					target: "lock.bureau_door",
				}),
			),
		);

		fireEvent.click(screen.getByRole("button", { name: "Quitter" }));
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "script",
					service: "turnOn",
					target: "script.home_leave",
				}),
			),
		);
	});
});

describe("AuroraClimateCard options", () => {
	const thermostat = {
		entity_id: "climate.radiateur_salon",
		state: "heat",
		attributes: {
			friendly_name: "Radiateur",
			current_temperature: 20.5,
			temperature: 21,
		},
	};
	const schedule = {
		entity_id: "schedule.salon_heating",
		state: "on",
		attributes: { friendly_name: "Planning salon" },
	};

	it("says Standby when the thermostat is switched off", () => {
		renderAurora(
			<AuroraClimateCard entityId={"climate.radiateur_salon" as never} />,
			{
				entities: [{ ...thermostat, state: "off" }],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Standby")).toBeInTheDocument();
	});

	it("says Arrêt when the integration is gone", () => {
		renderAurora(
			<AuroraClimateCard entityId={"climate.radiateur_salon" as never} />,
			{
				entities: [{ ...thermostat, state: "unavailable" }],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Arrêt")).toBeInTheDocument();
	});

	it("prints the schedule line and the title override", () => {
		renderAurora(
			<AuroraClimateCard
				entityId={"climate.radiateur_salon" as never}
				scheduleEntityId={"schedule.salon_heating" as never}
				titleOverride="Séjour"
			/>,
			{ entities: [thermostat, schedule], resetEntities: true },
		);

		expect(screen.getByText("Séjour")).toBeInTheDocument();
		expect(screen.getByText("Planning actif")).toBeInTheDocument();
	});
});

describe("room cells with a resolved spec", () => {
	const boiler = [
		{
			entity_id: "water_heater.ballon",
			state: "eco",
			attributes: {
				friendly_name: "Ballon",
				current_temperature: 54,
				temperature: 55,
			},
		},
		{
			entity_id: "sensor.ballon_probe",
			state: "54.2",
			attributes: {
				friendly_name: "Sonde ballon",
				unit_of_measurement: "°C",
				device_class: "temperature",
			},
		},
	];

	it("routes a water_heater spec to the boiler card", () => {
		renderAurora(
			<RoomEntityCell
				entityId={"water_heater.ballon" as never}
				spec={{
					kind: "water_heater",
					entityId: "water_heater.ballon",
					temperatureSensorId: "sensor.ballon_probe",
				}}
			/>,
			{
				entities: boiler.map((item) =>
					item.entity_id === "water_heater.ballon"
						? { ...item, state: "electric" }
						: item,
				),
				resetEntities: true,
			},
		);

		expect(screen.getByText("En chauffe • 54.2°C")).toBeInTheDocument();
	});

	it("routes a person spec to the person card", () => {
		renderAurora(
			<RoomEntityCell
				entityId={"person.emma" as never}
				spec={{ kind: "person", entityId: "person.emma", gender: "f" }}
			/>,
			{
				entities: [
					{
						entity_id: "person.emma",
						state: "home",
						attributes: { friendly_name: "Emma", entity_picture: "/emma.jpg" },
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByRole("img", { name: "Emma" })).toBeInTheDocument();
		expect(screen.getByText("Présente")).toBeInTheDocument();
	});

	it("routes a shortcut spec to a room-sheet entry", () => {
		const onOpenSheet = vi.fn();
		renderAurora(
			<RoomEntityCell
				entityId={"light.lampe_cuisine" as never}
				spec={{
					kind: "shortcut",
					entityId: "light.lampe_cuisine",
					labelOverride: "Éclairage",
				}}
				onOpenSheet={onOpenSheet}
			/>,
			{
				entities: [
					{
						entity_id: "light.lampe_cuisine",
						state: "on",
						attributes: { friendly_name: "Lampe cuisine" },
					},
				],
				resetEntities: true,
			},
		);

		fireEvent.click(screen.getByText("Éclairage"));
		expect(onOpenSheet).toHaveBeenCalled();
	});
});

describe("AuroraAreaCard with a room key", () => {
	it("merges the boiler probe into the boiler cell", () => {
		renderAurora(
			<AuroraAreaCard
				title="Buanderie"
				roomKey="buanderie"
				entityIds={
					[
						"water_heater.ballon",
						"sensor.ballon_probe",
						"light.lampe_buanderie",
					] as never
				}
			/>,
			{
				entities: [
					{
						entity_id: "water_heater.ballon",
						state: "eco",
						attributes: {
							friendly_name: "Ballon",
							current_temperature: 54,
							temperature: 55,
						},
					},
					{
						entity_id: "sensor.ballon_probe",
						state: "54.2",
						attributes: {
							friendly_name: "Sonde ballon",
							unit_of_measurement: "°C",
							device_class: "temperature",
						},
					},
					{
						entity_id: "light.lampe_buanderie",
						state: "on",
						attributes: { friendly_name: "Lampe buanderie" },
					},
				],
				resetEntities: true,
			},
		);

		// The probe is the tank's real reading: 54.0 is the boiler's own, stale
		// attribute and must not win just because the store is not at hand.
		expect(screen.getByText("Prêt • 54.2°C")).toBeInTheDocument();
		expect(screen.queryByText("Sonde ballon")).toBeNull();
		expect(screen.getByText("Lampe buanderie")).toBeInTheDocument();
	});

	it("renders the media section for the media room", () => {
		renderAurora(
			<AuroraAreaCard
				title="Média"
				roomKey="media"
				entityIds={["media_player.salon", "media_player.cuisine"] as never}
				relatedEntityIds={["select.conditional_media"]}
			/>,
			{
				entities: [
					{
						entity_id: "media_player.salon",
						state: "playing",
						attributes: { friendly_name: "Séjour", app_name: "Netflix" },
					},
					{
						entity_id: "media_player.cuisine",
						state: "idle",
						attributes: { friendly_name: "Cuisine", app_name: "Spotify" },
					},
					{
						entity_id: "select.conditional_media",
						state: "Cuisine",
						attributes: {
							friendly_name: "Conditional Media",
							options: ["Salon", "Cuisine"],
						},
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByTestId("media-slides")).toBeInTheDocument();
	});
});

describe("AuroraMediaPlayerCard with Home Assistant artwork", () => {
	const players = [
		{
			entity_id: "media_player.salon",
			state: "playing",
			attributes: {
				friendly_name: "Séjour",
				app_name: "spotify",
				media_title: "Nightcall",
				media_artist: "Kavinsky",
				media_content_type: "music",
				entity_picture: "/api/image/serve/poster/512x512",
			},
		},
	];

	afterEach(() => {
		window.__AURORA_CONFIG__ = undefined;
	});

	it("resolves a relative path against the Home Assistant origin", () => {
		window.__AURORA_CONFIG__ = { haUrl: "http://ha.local:8123" };

		expect(resolveHaAssetUrl("/api/image/serve/poster/512x512")).toBe(
			"http://ha.local:8123/api/image/serve/poster/512x512",
		);
		expect(resolveHaAssetUrl("https://cdn.local/poster.jpg")).toBe(
			"https://cdn.local/poster.jpg",
		);
		expect(resolveHaAssetUrl("data:image/png;base64,AAAA")).toBe(
			"data:image/png;base64,AAAA",
		);
		expect(resolveHaAssetUrl("")).toBeUndefined();
	});

	it("loads the room-cell artwork from the Home Assistant origin", () => {
		window.__AURORA_CONFIG__ = { haUrl: "http://ha.local:8123" };

		renderAurora(
			<AuroraMediaPlayerCard
				entityId={"media_player.salon" as never}
				variant="tile"
			/>,
			{ entities: players, resetEntities: true },
		);

		expect(screen.getByRole("img", { name: "Nightcall" })).toHaveAttribute(
			"src",
			"http://ha.local:8123/api/image/serve/poster/512x512",
		);
	});

	it("hides a broken artwork instead of printing its alt text on the tile", () => {
		renderAurora(
			<AuroraMediaPlayerCard
				entityId={"media_player.salon" as never}
				variant="tile"
			/>,
			{ entities: players, resetEntities: true },
		);

		fireEvent.error(screen.getByRole("img", { name: "Nightcall" }));

		expect(screen.queryByRole("img", { name: "Nightcall" })).toBeNull();
		expect(screen.getByText("Nightcall")).toBeInTheDocument();
		expect(screen.getByText("Spotify")).toBeInTheDocument();
	});
});

describe("AuroraNestHubCard", () => {
	type HubEntity = {
		entity_id: string;
		state?: string;
		attributes?: Record<string, unknown>;
	};

	const hub = (
		timers: Record<string, unknown> = { next_timer_status: "none" },
		timerState = "unavailable",
	): HubEntity[] => [
		{
			entity_id: "media_player.nesthub7ade",
			state: "idle",
			attributes: { friendly_name: "Nest Hub Cuisine", app_name: "Spotify" },
		},
		{
			entity_id: "sensor.nesthub7ade_timers",
			state: timerState,
			attributes: { friendly_name: "Nest Hub Cuisine Timers", ...timers },
		},
		{
			entity_id: "sensor.nesthub7ade_alarms",
			state: "unavailable",
			attributes: {
				friendly_name: "Nest Hub Cuisine Alarms",
				next_alarm_status: "none",
			},
		},
		{
			entity_id: "number.nesthub7ade_alarm_volume",
			state: "35",
			attributes: { friendly_name: "Nest Hub Cuisine Alarm volume" },
		},
		{
			entity_id: "switch.nesthub7ade_do_not_disturb",
			state: "off",
			attributes: { friendly_name: "Nest Hub Cuisine Do not disturb" },
		},
		{
			entity_id: "button.nesthub7ade_reboot",
			state: "unknown",
			attributes: { friendly_name: "Nest Hub Cuisine Reboot" },
		},
	];

	const withState = (
		list: HubEntity[],
		entityId: string,
		state: string,
		attributes: Record<string, unknown> = {},
	) =>
		list.map((item) =>
			item.entity_id === entityId
				? { ...item, state, attributes: { ...item.attributes, ...attributes } }
				: item,
		);

	it("reads as idle when no timer runs", () => {
		renderAurora(
			<AuroraNestHubCard
				entityId={"sensor.nesthub7ade_timers" as never}
				mediaPlayerEntityId={"media_player.nesthub7ade" as never}
				timersEntityId={"sensor.nesthub7ade_timers" as never}
			/>,
			{ entities: hub(), resetEntities: true },
		);

		expect(screen.getByText("Nest Hub Cuisine")).toBeInTheDocument();
		expect(screen.getByText("Aucun minuteur")).toBeInTheDocument();
	});

	it("writes a phrase readout as prose so it never truncates", () => {
		renderAurora(
			<AuroraNestHubCard
				entityId={"sensor.nesthub7ade_timers" as never}
				timersEntityId={"sensor.nesthub7ade_timers" as never}
			/>,
			{ entities: hub(), resetEntities: true },
		);

		const readout = screen.getByText("Aucun minuteur");
		expect(readout).toHaveClass("text-base");
		expect(readout).toHaveClass("line-clamp-2");
		expect(readout).not.toHaveClass("text-2xl");
		expect(readout).not.toHaveClass("truncate");
	});

	it("keeps the display size for a real countdown", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));

		renderAurora(
			<AuroraNestHubCard
				entityId={"sensor.nesthub7ade_timers" as never}
				timersEntityId={"sensor.nesthub7ade_timers" as never}
			/>,
			{
				entities: hub({
					next_timer_status: "set",
					timers: [
						{
							timer_id: "t1",
							status: "set",
							label: "Pâtes",
							fire_time: "2026-12-11T12:09:42Z",
						},
					],
				}),
				resetEntities: true,
			},
		);

		const readout = screen.getByText("09:42");
		expect(readout).toHaveClass("text-2xl");
		expect(readout).not.toHaveClass("text-base");
	});

	it("counts a running timer down", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));

		renderAurora(
			<AuroraNestHubCard
				entityId={"sensor.nesthub7ade_timers" as never}
				timersEntityId={"sensor.nesthub7ade_timers" as never}
			/>,
			{
				entities: hub({
					next_timer_status: "set",
					timers: [
						{
							timer_id: "t1",
							status: "set",
							label: "Pâtes",
							fire_time: "2026-12-11T12:09:42Z",
						},
					],
				}),
				resetEntities: true,
			},
		);

		expect(screen.getByText("09:42")).toBeInTheDocument();
		expect(screen.getByText("Pâtes")).toBeInTheDocument();
	});

	it("says the alarm is ringing while a timer rings", () => {
		renderAurora(
			<AuroraNestHubCard
				entityId={"sensor.nesthub7ade_timers" as never}
				timersEntityId={"sensor.nesthub7ade_timers" as never}
			/>,
			{
				entities: hub({
					next_timer_status: "ringing",
					timers: [{ timer_id: "t1", status: "ringing", label: "Pâtes" }],
				}),
				resetEntities: true,
			},
		);

		expect(screen.getByText("Sonnerie !")).toBeInTheDocument();
	});

	it("prints the next alarm when no timer runs", () => {
		const fire = new Date("2026-12-12T06:30:00Z");
		const expected = `${String(fire.getHours()).padStart(2, "0")}:${String(
			fire.getMinutes(),
		).padStart(2, "0")}`;

		renderAurora(
			<AuroraNestHubCard
				entityId={"sensor.nesthub7ade_timers" as never}
				alarmsEntityId={"sensor.nesthub7ade_alarms" as never}
			/>,
			{
				entities: withState(hub(), "sensor.nesthub7ade_alarms", "unavailable", {
					next_alarm_status: "set",
					alarms: [
						{
							alarm_id: "a1",
							status: "set",
							label: "Réveil",
							fire_time: fire.toISOString(),
						},
					],
				}),
				resetEntities: true,
			},
		);

		expect(screen.getByText(`Alarme ${expected}`)).toBeInTheDocument();
	});

	it("opens its modal on a right click without touching playback", () => {
		const onCallService = vi.fn();

		renderAurora(
			<AuroraNestHubCard
				entityId={"media_player.nesthub7ade" as never}
				mediaPlayerEntityId={"media_player.nesthub7ade" as never}
			/>,
			{ entities: hub(), resetEntities: true, onCallService },
		);

		fireEvent.contextMenu(screen.getByText("Nest Hub Cuisine"));

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(onCallService).not.toHaveBeenCalled();
	});

	it("plays from the tile badge without opening the modal", async () => {
		const onCallService = vi.fn();

		renderAurora(
			<AuroraNestHubCard
				entityId={"media_player.nesthub7ade" as never}
				mediaPlayerEntityId={"media_player.nesthub7ade" as never}
			/>,
			{
				entities: withState(hub(), "media_player.nesthub7ade", "playing"),
				resetEntities: true,
				onCallService,
			},
		);

		fireEvent.click(screen.getByRole("button", { name: "Pause" }));

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "media_player",
					service: "mediaPause",
					target: "media_player.nesthub7ade",
				}),
			),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("drives playback and the hub settings from its modal", async () => {
		const onCallService = vi.fn();

		renderAurora(
			<AuroraNestHubCard
				entityId={"media_player.nesthub7ade" as never}
				mediaPlayerEntityId={"media_player.nesthub7ade" as never}
				timersEntityId={"sensor.nesthub7ade_timers" as never}
				alarmsEntityId={"sensor.nesthub7ade_alarms" as never}
				alarmVolumeEntityId={"number.nesthub7ade_alarm_volume" as never}
				dndSwitchEntityId={"switch.nesthub7ade_do_not_disturb" as never}
				rebootButtonEntityId={"button.nesthub7ade_reboot" as never}
			/>,
			{
				entities: withState(hub(), "media_player.nesthub7ade", "playing", {
					media_title: "Nightcall",
					media_artist: "Kavinsky",
				}),
				resetEntities: true,
				onCallService,
			},
		);

		fireEvent.click(screen.getByText("Nest Hub Cuisine"));
		const dialog = screen.getByRole("dialog");

		expect(within(dialog).getByText("Nightcall")).toBeInTheDocument();
		expect(
			within(dialog).getByText("Aucun minuteur actif"),
		).toBeInTheDocument();
		expect(
			within(dialog).getByText("Aucune alarme programmée"),
		).toBeInTheDocument();

		fireEvent.click(within(dialog).getByRole("button", { name: "Pause" }));
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "media_player",
					service: "mediaPause",
				}),
			),
		);

		fireEvent.click(within(dialog).getByRole("button", { name: "Suivant" }));
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "media_player",
					service: "mediaNextTrack",
				}),
			),
		);

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Ne pas déranger" }),
		);
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "switch",
					service: "toggle",
					target: "switch.nesthub7ade_do_not_disturb",
				}),
			),
		);

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Volume alarme +" }),
		);
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "number",
					service: "setValue",
					target: "number.nesthub7ade_alarm_volume",
					serviceData: { value: "40" },
				}),
			),
		);

		fireEvent.click(within(dialog).getByRole("button", { name: "Redémarrer" }));
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "button",
					service: "press",
					target: "button.nesthub7ade_reboot",
				}),
			),
		);
	});

	it("renders a standalone card from its registry spec", () => {
		const spec = specForStandaloneCard(
			"nest_hub",
			"sensor.nesthub7ade_timers",
			[
				"media_player.nesthub7ade",
				"sensor.nesthub7ade_alarms",
				"number.nesthub7ade_alarm_volume",
				"switch.nesthub7ade_do_not_disturb",
				"button.nesthub7ade_reboot",
			],
		);

		renderAurora(
			<AuroraNestHubCard
				entityId={spec?.entityId as never}
				mediaPlayerEntityId={spec?.mediaPlayerEntityId as never}
				timersEntityId={spec?.timersEntityId as never}
				alarmsEntityId={spec?.alarmsEntityId as never}
				alarmVolumeEntityId={spec?.alarmVolumeEntityId as never}
				dndSwitchEntityId={spec?.dndSwitchEntityId as never}
				rebootButtonEntityId={spec?.rebootButtonEntityId as never}
			/>,
			{ entities: hub(), resetEntities: true },
		);

		expect(screen.getByText("Nest Hub Cuisine")).toBeInTheDocument();
		expect(screen.getByText("Aucun minuteur")).toBeInTheDocument();
	});
});
