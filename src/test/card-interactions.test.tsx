import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraAlarmCard } from "../components/aurora/AuroraAlarmCard";
import { AuroraClimateCard } from "../components/aurora/AuroraClimateCard";
import { AuroraCoverCard } from "../components/aurora/AuroraCoverCard";
import { AuroraLockCard } from "../components/aurora/AuroraLockCard";
import { AuroraNumberCard } from "../components/aurora/AuroraNumberCard";
import { AuroraSelectCard } from "../components/aurora/AuroraSelectCard";
import { AuroraTimerCard } from "../components/aurora/AuroraTimerCard";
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
