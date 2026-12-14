import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraAlarmCard } from "../components/aurora/AuroraAlarmCard";
import { AuroraClimateCard } from "../components/aurora/AuroraClimateCard";
import { AuroraCoverCard } from "../components/aurora/AuroraCoverCard";
import { AuroraEvChargerCard } from "../components/aurora/AuroraEvChargerCard";
import { AuroraLightCard } from "../components/aurora/AuroraLightCard";
import { AuroraLockCard } from "../components/aurora/AuroraLockCard";
import { AuroraNumberCard } from "../components/aurora/AuroraNumberCard";
import { AuroraSelectCard } from "../components/aurora/AuroraSelectCard";
import { AuroraTimerCard } from "../components/aurora/AuroraTimerCard";
import { AuroraTriggerCard } from "../components/aurora/AuroraTriggerCard";
import { renderAurora } from "./utils/renderAurora";

describe("card pointer, touch & state interactions", () => {
	it("Cover, Number, and Climate cards do not open dialogs on passive pointerLeave", () => {
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<div>
				<AuroraCoverCard entityId="cover.blinds" />
				<AuroraNumberCard entityId="number.target" />
				<AuroraClimateCard entityId="climate.living" />
			</div>,
			{
				entities: [
					{
						entity_id: "cover.blinds",
						state: "closed",
						attributes: { friendly_name: "Blinds", current_position: 0 },
					},
					{
						entity_id: "number.target",
						state: "40",
						attributes: { friendly_name: "Target", min: 0, max: 100, step: 1 },
					},
					{
						entity_id: "climate.living",
						state: "heat",
						attributes: {
							friendly_name: "Living Thermostat",
							temperature: 21,
							current_temperature: 0,
							min_temp: 15,
							max_temp: 28,
						},
					},
				],
				onCallService,
			},
		);

		for (const el of container.querySelectorAll(".touch-none")) {
			fireEvent.pointerLeave(el);
		}
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(onCallService).not.toHaveBeenCalled();
		// 0° current temperature still renders cleanly
		expect(screen.getByText(/0°/)).toBeInTheDocument();
	});

	it("AuroraSelectCard opens cleanly after a short touch tap and uses static color classes", () => {
		const { container } = renderAurora(
			<AuroraSelectCard entityId="input_select.mode" />,
			{
				entities: [
					{
						entity_id: "input_select.mode",
						state: "Eco",
						attributes: {
							friendly_name: "HVAC Mode",
							options: ["Eco", "Boost"],
						},
					},
				],
			},
		);

		const tile = container.querySelector(".cursor-pointer")!;
		fireEvent.touchStart(tile);
		fireEvent.touchEnd(tile);
		fireEvent.click(tile);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(container.innerHTML).toContain("text-green-400");
	});

	it("AuroraTimerCard pointerLeave while idle does not throw releasePointerCapture", () => {
		renderAurora(<AuroraTimerCard entityId="timer.kitchen" />, {
			entities: [
				{
					entity_id: "timer.kitchen",
					state: "idle",
					attributes: { friendly_name: "Kitchen Timer", duration: "0:05:00" },
				},
			],
		});

		fireEvent.click(screen.getByText("Kitchen Timer"));
		const dial = document.querySelector(".cursor-grab")!;
		expect(() => fireEvent.pointerLeave(dial)).not.toThrow();
	});

	it("AuroraAlarmCard sends PIN code in serviceData on disarm", () => {
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<AuroraAlarmCard entityId="alarm_control_panel.home" />,
			{
				entities: [
					{
						entity_id: "alarm_control_panel.home",
						state: "armed_away",
						attributes: { friendly_name: "Home Alarm", code_format: "number" },
					},
				],
				onCallService,
			},
		);

		fireEvent.click(container.querySelector(".cursor-pointer")!);
		fireEvent.click(screen.getByRole("button", { name: "1" }));
		fireEvent.click(screen.getByRole("button", { name: "2" }));
		fireEvent.click(screen.getByRole("button", { name: "3" }));
		fireEvent.click(screen.getByRole("button", { name: "4" }));
		fireEvent.click(screen.getByRole("button", { name: /Disarm/i }));

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "alarm_control_panel",
				service: "alarmDisarm",
				target: "alarm_control_panel.home",
				serviceData: { code: "1234" },
			}),
		);
	});

	it("AuroraLockCard distinguishes unavailable/jammed states and shows 0% battery", () => {
		renderAurora(
			<div>
				<AuroraLockCard entityId="lock.front" />
				<AuroraLockCard entityId="lock.back" />
			</div>,
			{
				entities: [
					{
						entity_id: "lock.front",
						state: "unavailable",
						attributes: { friendly_name: "Front Door", battery_level: 0 },
					},
					{
						entity_id: "lock.back",
						state: "jammed",
						attributes: { friendly_name: "Back Door" },
					},
				],
			},
		);

		expect(screen.queryByText("Ouvert")).not.toBeInTheDocument();
		expect(screen.getByText("Indisponible")).toBeInTheDocument();
		expect(screen.getByText("Bloqué")).toBeInTheDocument();
		expect(screen.getByText("Batterie 0%")).toBeInTheDocument();
	});
});

describe("right-click opens the inspector and never runs the primary action", () => {
	const rightClick = (el: Element) => {
		fireEvent.pointerDown(el, { button: 2 });
		fireEvent.pointerUp(el, { button: 2 });
		fireEvent.contextMenu(el);
	};

	const lampEntities = [
		{
			entity_id: "light.lamp",
			state: "on",
			attributes: { friendly_name: "Lamp", brightness: 180 },
		},
	];

	it("AuroraLightCard opens the dialog without toggling", () => {
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<AuroraLightCard entityId={"light.lamp" as never} />,
			{ entities: lampEntities, onCallService, resetEntities: true },
		);

		rightClick(container.querySelector(".cursor-pointer")!);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(onCallService).not.toHaveBeenCalled();
	});

	it("AuroraLightCard still toggles on a primary tap", () => {
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<AuroraLightCard entityId={"light.lamp" as never} />,
			{ entities: lampEntities, onCallService, resetEntities: true },
		);

		const tile = container.querySelector(".cursor-pointer")!;
		fireEvent.pointerDown(tile, { button: 0 });
		fireEvent.pointerUp(tile, { button: 0 });

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "light",
				service: "toggle",
				target: "light.lamp",
			}),
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("AuroraEvChargerCard opens the dialog without pausing the session", () => {
		vi.useFakeTimers();
		try {
			const onCallService = vi.fn();
			const { container } = renderAurora(
				<AuroraEvChargerCard
					entityId={"sensor.wallbox_status" as never}
					toggleEntityId={"switch.wallbox_pause_resume" as never}
				/>,
				{
					entities: [
						{
							entity_id: "sensor.wallbox_status",
							state: "charging",
							attributes: { friendly_name: "Borne garage" },
						},
						{
							entity_id: "switch.wallbox_pause_resume",
							state: "on",
							attributes: { friendly_name: "Pause borne" },
						},
					],
					onCallService,
					resetEntities: true,
				},
			);

			const card = container.querySelector(".touch-none") as HTMLElement;
			fireEvent.pointerDown(card, { button: 2 });
			// A right-click must not arm the long press that pauses the session.
			vi.advanceTimersByTime(600);
			expect(onCallService).not.toHaveBeenCalled();

			vi.useRealTimers();
			fireEvent.pointerUp(card, { button: 2 });
			fireEvent.contextMenu(card);

			expect(screen.getByRole("dialog")).toBeInTheDocument();
			expect(onCallService).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("AuroraTriggerCard opens the inspector without running the script", () => {
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<AuroraTriggerCard
				domain="script"
				target={"script.morning" as never}
				title="Morning"
			/>,
			{
				entities: [
					{
						entity_id: "script.morning",
						state: "off",
						attributes: { friendly_name: "Morning" },
					},
				],
				onCallService,
				resetEntities: true,
			},
		);

		rightClick(container.querySelector(".aspect-square")!);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(onCallService).not.toHaveBeenCalled();
	});

	it("AuroraCoverCard opens the inspector without moving the cover", () => {
		const onCallService = vi.fn();
		const { container } = renderAurora(
			<AuroraCoverCard entityId={"cover.blinds" as never} />,
			{
				entities: [
					{
						entity_id: "cover.blinds",
						state: "closed",
						attributes: { friendly_name: "Blinds", current_position: 0 },
					},
				],
				onCallService,
				resetEntities: true,
			},
		);

		rightClick(container.querySelector(".touch-none")!);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(onCallService).not.toHaveBeenCalled();
	});
});
