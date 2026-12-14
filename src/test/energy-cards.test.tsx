import { fireEvent, screen, waitFor } from "@testing-library/react";
import { House } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuroraCarCard } from "@/components/aurora/AuroraCarCard";
import {
	AuroraEvChargerCard,
	evStatusLabel,
	normalisePower,
} from "@/components/aurora/AuroraEvChargerCard";
import {
	AuroraTimerCard,
	isWithinHours,
} from "@/components/aurora/AuroraTimerCard";
import { AuroraTriggerCard } from "@/components/aurora/AuroraTriggerCard";
import { AuroraWaterHeaterCard } from "@/components/aurora/AuroraWaterHeaterCard";
import { renderAurora } from "./utils/renderAurora";

const hapticStub = () => {
	Object.defineProperty(navigator, "vibrate", {
		configurable: true,
		value: vi.fn(),
	});
};

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("AuroraWaterHeaterCard", () => {
	const boiler = [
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
			entity_id: "sensor.ballon_probe",
			state: "54.2",
			attributes: { friendly_name: "Sonde ballon", unit_of_measurement: "°C" },
		},
		{
			entity_id: "binary_sensor.ballon_charging",
			state: "on",
			attributes: { friendly_name: "Chauffe ballon" },
		},
		{
			entity_id: "number.ballon_target",
			state: "55",
			attributes: {
				friendly_name: "Consigne ballon",
				min: 30,
				max: 70,
				step: 0.5,
				unit_of_measurement: "°C",
			},
		},
	];

	it("reads the external probe and the charging contact", () => {
		renderAurora(
			<AuroraWaterHeaterCard
				entityId={"water_heater.ballon" as never}
				temperatureSensorId={"sensor.ballon_probe" as never}
				chargingBinaryId={"binary_sensor.ballon_charging" as never}
				targetNumberId={"number.ballon_target" as never}
			/>,
			{ entities: boiler, resetEntities: true },
		);

		expect(screen.getByText("Ballon ECS")).toBeInTheDocument();
		expect(screen.getByText("En chauffe • 54.2°C")).toBeInTheDocument();
		expect(screen.getByText("Consigne 55.0°C")).toBeInTheDocument();
	});

	it("falls back to the boiler's own attributes", () => {
		renderAurora(
			<AuroraWaterHeaterCard entityId={"water_heater.ballon" as never} />,
			{
				entities: [
					{
						entity_id: "water_heater.ballon",
						state: "electric",
						attributes: {
							friendly_name: "Ballon ECS",
							current_temperature: 61.5,
							temperature: 62,
							unit_of_measurement: "°C",
						},
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("En chauffe • 61.5°C")).toBeInTheDocument();
		expect(screen.getByText("Consigne 62.0°C")).toBeInTheDocument();
	});

	it("says Prêt when the tank is up to temperature", () => {
		renderAurora(
			<AuroraWaterHeaterCard
				entityId={"water_heater.ballon" as never}
				chargingBinaryId={"binary_sensor.ballon_charging" as never}
			/>,
			{
				entities: [boiler[0], { ...boiler[2], state: "off" }],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Prêt • 54.0°C")).toBeInTheDocument();
	});

	it("reads the live action, not the operation mode", () => {
		renderAurora(
			<AuroraWaterHeaterCard entityId={"water_heater.ballon" as never} />,
			{
				entities: [
					{
						entity_id: "water_heater.ballon",
						// `electric` is how the boiler is configured, not what it
						// is doing: only `hvac_action` knows it is heating now.
						state: "electric",
						attributes: {
							friendly_name: "Ballon ECS",
							current_temperature: 48,
							temperature: 55,
							hvac_action: "heating",
						},
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("En chauffe • 48.0°C")).toBeInTheDocument();
	});

	it("does not call a boiler in standby En chauffe", () => {
		renderAurora(
			<AuroraWaterHeaterCard entityId={"water_heater.ballon" as never} />,
			{
				entities: [
					{
						entity_id: "water_heater.ballon",
						state: "electric",
						attributes: {
							friendly_name: "Ballon ECS",
							current_temperature: 54,
							temperature: 55,
							hvac_action: "idle",
						},
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Prêt • 54.0°C")).toBeInTheDocument();
	});

	it("says Veille when the integration has no state", () => {
		renderAurora(
			<AuroraWaterHeaterCard entityId={"water_heater.ballon" as never} />,
			{
				entities: [
					{
						entity_id: "water_heater.ballon",
						state: "unavailable",
						attributes: { friendly_name: "Ballon ECS" },
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Veille")).toBeInTheDocument();
	});

	it("writes the number setpoint when the boiler exposes one", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraWaterHeaterCard
				entityId={"water_heater.ballon" as never}
				targetNumberId={"number.ballon_target" as never}
			/>,
			{ entities: boiler, resetEntities: true, onCallService },
		);

		fireEvent.click(screen.getByText("Ballon ECS"));
		fireEvent.click(
			screen.getByRole("button", { name: "Augmenter la consigne" }),
		);

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "number",
					service: "setValue",
					target: "number.ballon_target",
					serviceData: { value: "55.5" },
				}),
			),
		);
	});

	it("falls back to water_heater.setTemperature without a number entity", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraWaterHeaterCard entityId={"water_heater.ballon" as never} />,
			{
				entities: boiler,
				resetEntities: true,
				onCallService,
			},
		);

		fireEvent.click(screen.getByText("Ballon ECS"));
		fireEvent.click(
			screen.getByRole("button", { name: "Diminuer la consigne" }),
		);

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "water_heater",
					service: "setTemperature",
					target: "water_heater.ballon",
					serviceData: { temperature: 54.5 },
				}),
			),
		);
	});

	it("sets the operation mode from the inspector", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraWaterHeaterCard entityId={"water_heater.ballon" as never} />,
			{
				entities: boiler,
				resetEntities: true,
				onCallService,
			},
		);

		fireEvent.click(screen.getByText("Ballon ECS"));
		fireEvent.click(screen.getByRole("button", { name: "performance" }));

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "water_heater",
					service: "setOperationMode",
					serviceData: { operation_mode: "performance" },
				}),
			),
		);
	});
});

describe("AuroraEvChargerCard", () => {
	const station = [
		{
			entity_id: "sensor.wallbox_status",
			state: "charging",
			attributes: { friendly_name: "Borne garage" },
		},
		{
			entity_id: "sensor.wallbox_power",
			state: "7420",
			attributes: {
				friendly_name: "Puissance borne",
				unit_of_measurement: "W",
				device_class: "power",
			},
		},
		{
			entity_id: "switch.wallbox_pause_resume",
			state: "on",
			attributes: { friendly_name: "Pause borne" },
		},
		{
			entity_id: "number.wallbox_current_limit",
			state: "16",
			attributes: {
				friendly_name: "Limite borne",
				min: 6,
				max: 32,
				step: 2,
				unit_of_measurement: "A",
			},
		},
	];

	it("normalises watts to kilowatts and translates the state", () => {
		expect(normalisePower("7420", "W")).toEqual({ value: 7.42, unit: "kW" });
		expect(normalisePower("11", "kW")).toEqual({ value: 11, unit: "kW" });
		expect(normalisePower("", "W")).toBeUndefined();

		expect(evStatusLabel("charging")).toBe("En charge");
		expect(evStatusLabel("ready")).toBe("Prêt");
		expect(evStatusLabel("paused")).toBe("En pause");
		expect(evStatusLabel("disconnected")).toBe("Débranché");
		expect(evStatusLabel("unavailable")).toBe("Hors ligne");
		expect(evStatusLabel("vendredi")).toBe("vendredi");
	});

	it("shows the power in kW and the translated status", () => {
		renderAurora(
			<AuroraEvChargerCard
				entityId={"sensor.wallbox_status" as never}
				powerEntityId={"sensor.wallbox_power" as never}
			/>,
			{ entities: station, resetEntities: true },
		);

		expect(screen.getByText("Borne garage")).toBeInTheDocument();
		expect(screen.getByText("7.4")).toBeInTheDocument();
		expect(screen.getByText("kW")).toBeInTheDocument();
		expect(screen.getByText("En charge")).toBeInTheDocument();
	});

	it("names the station from its state when the tile falls back to a meter", () => {
		renderAurora(
			<AuroraEvChargerCard
				entityId={"sensor.wallbox_added_energy" as never}
				statusEntityId={"sensor.wallbox_status" as never}
				powerEntityId={"sensor.wallbox_power" as never}
			/>,
			{
				entities: [
					...station,
					{
						entity_id: "sensor.wallbox_added_energy",
						state: "20.62",
						attributes: {
							friendly_name: "Énergie ajoutée",
							unit_of_measurement: "kWh",
						},
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("En charge")).toBeInTheDocument();
		expect(screen.queryByText("20.62")).toBeNull();
	});

	it("shows the status alone when no power sensor is linked", () => {
		renderAurora(
			<AuroraEvChargerCard entityId={"sensor.wallbox_status" as never} />,
			{ entities: station, resetEntities: true },
		);

		expect(screen.getByText("En charge")).toBeInTheDocument();
		expect(screen.queryByText("kW")).toBeNull();
	});

	it("pauses the session from the inspector", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraEvChargerCard
				entityId={"sensor.wallbox_status" as never}
				toggleEntityId={"switch.wallbox_pause_resume" as never}
			/>,
			{ entities: station, resetEntities: true, onCallService },
		);

		fireEvent.pointerDown(screen.getByText("Borne garage"));
		fireEvent.pointerUp(screen.getByText("Borne garage"));
		fireEvent.click(screen.getByRole("button", { name: "Pause" }));

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "switch",
					service: "toggle",
					target: "switch.wallbox_pause_resume",
				}),
			),
		);
	});

	it("toggles the station on a long press", async () => {
		hapticStub();
		vi.useFakeTimers();
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<AuroraEvChargerCard
				entityId={"sensor.wallbox_status" as never}
				toggleEntityId={"switch.wallbox_pause_resume" as never}
			/>,
			{ entities: station, resetEntities: true, onCallService },
		);

		const card = container.querySelector(".touch-none") as HTMLElement;
		fireEvent.pointerDown(card);
		vi.advanceTimersByTime(600);

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "switch",
				service: "toggle",
				target: "switch.wallbox_pause_resume",
			}),
		);
	});

	it("keeps the card usable without a control entity", () => {
		renderAurora(
			<AuroraEvChargerCard entityId={"sensor.wallbox_status" as never} />,
			{
				entities: [{ ...station[0], state: "ready" }, station[1]],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Prêt")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
	});

	it("writes the current limit from the inspector", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraEvChargerCard
				entityId={"sensor.wallbox_status" as never}
				currentLimitEntityId={"number.wallbox_current_limit" as never}
			/>,
			{ entities: station, resetEntities: true, onCallService },
		);

		fireEvent.pointerDown(screen.getByText("Borne garage"));
		fireEvent.pointerUp(screen.getByText("Borne garage"));
		fireEvent.click(
			screen.getByRole("button", { name: "Augmenter la limite" }),
		);

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "number",
					service: "setValue",
					target: "number.wallbox_current_limit",
					serviceData: { value: "18" },
				}),
			),
		);
	});
});

describe("AuroraCarCard variant=cell", () => {
	const vehicles = [
		{
			entity_id: "lock.model_3_lock",
			state: "locked",
			attributes: { friendly_name: "Model 3" },
		},
		{
			entity_id: "sensor.model_3_battery",
			state: "78",
			attributes: { friendly_name: "Batterie", unit_of_measurement: "%" },
		},
		{
			entity_id: "sensor.model_3_range",
			state: "312",
			attributes: { friendly_name: "Autonomie", unit_of_measurement: "km" },
		},
		{
			entity_id: "lock.zoe_lock",
			state: "locked",
			attributes: { friendly_name: "Zoé" },
		},
		{
			entity_id: "sensor.zoe_battery",
			state: "41",
			attributes: { friendly_name: "Batterie Zoé", unit_of_measurement: "%" },
		},
		{
			entity_id: "sensor.zoe_range",
			state: "210",
			attributes: { friendly_name: "Autonomie Zoé", unit_of_measurement: "km" },
		},
	];

	it("renders the compact face with battery and range", () => {
		renderAurora(
			<AuroraCarCard
				variant="cell"
				entityId={"lock.model_3_lock" as never}
				relatedEntityIds={
					["sensor.model_3_battery", "sensor.model_3_range"] as never
				}
			/>,
			{ entities: vehicles, resetEntities: true },
		);

		expect(screen.getByText("Model 3")).toBeInTheDocument();
		expect(screen.getByText("78%")).toBeInTheDocument();
		expect(screen.getByText("312 km")).toBeInTheDocument();
	});

	it("keeps two vehicles independent", () => {
		renderAurora(
			<>
				<AuroraCarCard
					variant="cell"
					entityId={"lock.model_3_lock" as never}
					relatedEntityIds={
						["sensor.model_3_battery", "sensor.model_3_range"] as never
					}
				/>
				<AuroraCarCard
					variant="cell"
					entityId={"lock.zoe_lock" as never}
					relatedEntityIds={["sensor.zoe_battery", "sensor.zoe_range"] as never}
				/>
			</>,
			{ entities: vehicles, resetEntities: true },
		);

		expect(screen.getByText("78%")).toBeInTheDocument();
		expect(screen.getByText("41%")).toBeInTheDocument();
		expect(screen.getByText("312 km")).toBeInTheDocument();
		expect(screen.getByText("210 km")).toBeInTheDocument();
	});

	it("drops the role word of the module that names the car", () => {
		renderAurora(
			<AuroraCarCard
				variant="cell"
				entityId={"lock.tesla_model_3_highland_lock" as never}
				relatedEntityIds={
					["sensor.ve_batterie_tesla", "sensor.ve_autonomie_tesla"] as never
				}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "lock.tesla_model_3_highland_lock",
						state: "locked",
						attributes: { friendly_name: "Tesla Model 3 Highland Lock" },
					},
					{
						entity_id: "sensor.ve_batterie_tesla",
						state: "78",
						attributes: { friendly_name: "VE Batterie Tesla" },
					},
					{
						entity_id: "sensor.ve_autonomie_tesla",
						state: "285",
						attributes: { friendly_name: "VE Autonomie Tesla" },
					},
				],
			},
		);

		expect(screen.getByText("Tesla Model 3 Highland")).toBeInTheDocument();
		expect(screen.queryByText("Tesla Model 3 Highland Lock")).toBeNull();
		expect(screen.getByText("78%")).toBeInTheDocument();
	});

	it("opens the vehicle dialog from the cell", () => {
		renderAurora(
			<AuroraCarCard
				variant="cell"
				entityId={"lock.model_3_lock" as never}
				relatedEntityIds={
					["sensor.model_3_battery", "sensor.model_3_range"] as never
				}
			/>,
			{ entities: vehicles, resetEntities: true },
		);

		fireEvent.click(screen.getByText("Model 3"));
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});
});

describe("AuroraTimerCard options", () => {
	const timer = [
		{
			entity_id: "timer.kitchen",
			state: "idle",
			attributes: { friendly_name: "Minuteur cuisine", duration: "0:05:00" },
		},
	];

	it("reads a locked window, including one that wraps midnight", () => {
		const at = (hour: number) => new Date(2026, 0, 1, hour, 30).getTime();
		expect(isWithinHours(at(20), [19, 23])).toBe(true);
		expect(isWithinHours(at(18), [19, 23])).toBe(false);
		expect(isWithinHours(at(23), [19, 23])).toBe(false);
		expect(isWithinHours(at(23), [22, 6])).toBe(true);
		expect(isWithinHours(at(3), [22, 6])).toBe(true);
		expect(isWithinHours(at(12), [22, 6])).toBe(false);
		expect(isWithinHours(at(12), [12, 12])).toBe(false);
	});

	it("starts the boost script from an idle timer", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraTimerCard
				entityId={"timer.kitchen" as never}
				startScriptEntityId={"script.boost_kitchen" as never}
				idleLabel="En attente"
			/>,
			{ entities: timer, resetEntities: true, onCallService },
		);

		expect(screen.getByText("En attente")).toBeInTheDocument();
		fireEvent.click(screen.getByText("Minuteur cuisine"));

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "script",
					service: "turnOn",
					target: "script.boost_kitchen",
				}),
			),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("opens the inspector when idle and no script is linked", () => {
		renderAurora(<AuroraTimerCard entityId={"timer.kitchen" as never} />, {
			entities: timer,
			resetEntities: true,
		});

		fireEvent.click(screen.getByText("Minuteur cuisine"));
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("cancels a running timer on a long press", async () => {
		hapticStub();
		vi.useFakeTimers();
		const onCallService = vi.fn();
		renderAurora(<AuroraTimerCard entityId={"timer.kitchen" as never} />, {
			entities: [
				{
					...timer[0],
					state: "active",
					attributes: {
						friendly_name: "Minuteur cuisine",
						duration: "0:05:00",
						finishes_at: new Date(Date.now() + 60_000).toISOString(),
					},
				},
			],
			resetEntities: true,
			onCallService,
		});

		fireEvent.pointerDown(screen.getByText("Minuteur cuisine"));
		vi.advanceTimersByTime(600);

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "timer",
				service: "cancel",
				target: "timer.kitchen",
			}),
		);
	});

	it("shows the locked evening window and ignores the tap", () => {
		renderAurora(
			<AuroraTimerCard
				entityId={"timer.kitchen" as never}
				lockedHours={[0, 24]}
			/>,
			{ entities: timer, resetEntities: true },
		);

		expect(screen.getByText("En cours (0h-24h)")).toBeInTheDocument();
		fireEvent.click(screen.getByText("Minuteur cuisine"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("AuroraTriggerCard options", () => {
	it("replaces the domain caption with its configured state", () => {
		renderAurora(
			<AuroraTriggerCard
				domain="script"
				target={"script.home_arrive" as never}
				title="Mode Maison"
				stateDisplay="Auto"
			/>,
			{
				entities: [
					{
						entity_id: "script.home_arrive",
						state: "off",
						attributes: { friendly_name: "Mode Maison" },
					},
				],
				resetEntities: true,
			},
		);

		expect(screen.getByText("Mode Maison")).toBeInTheDocument();
		expect(screen.getByText("Auto")).toBeInTheDocument();
		expect(screen.queryByText("script")).toBeNull();
	});

	it("skips the inspector when the hold modal is disabled", () => {
		hapticStub();
		vi.useFakeTimers();
		const onCallService = vi.fn();
		renderAurora(
			<AuroraTriggerCard
				domain="script"
				target={"script.home_arrive" as never}
				title="Mode Maison"
				disableHoldModal
			/>,
			{
				entities: [
					{
						entity_id: "script.home_arrive",
						state: "off",
						attributes: { friendly_name: "Mode Maison" },
					},
				],
				resetEntities: true,
				onCallService,
			},
		);

		fireEvent.pointerDown(screen.getByText("Mode Maison"));
		vi.advanceTimersByTime(700);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(onCallService).not.toHaveBeenCalled();
	});

	it("draws the icon it is given", () => {
		const { container } = renderAurora(
			<AuroraTriggerCard
				domain="script"
				target={"script.home_arrive" as never}
				title="Mode Maison"
				iconOverride={House}
			/>,
			{
				entities: [
					{
						entity_id: "script.home_arrive",
						state: "off",
						attributes: { friendly_name: "Mode Maison" },
					},
				],
				resetEntities: true,
			},
		);

		expect(container.querySelector(".lucide-house")).not.toBeNull();
	});
});
