import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraAlarmCard } from "@/components/aurora/AuroraAlarmCard";
import { AuroraButtonCard } from "@/components/aurora/AuroraButtonCard";
import { AuroraCoverCard } from "@/components/aurora/AuroraCoverCard";
import { AuroraNumberCard } from "@/components/aurora/AuroraNumberCard";
import { AuroraTimeCard } from "@/components/aurora/AuroraTimeCard";
import { getLightCapabilities } from "@/lib/lightCapabilities";
import { renderAurora } from "./utils/renderAurora";

describe("@hakit/core v6 resilience and HA 2026 upgrades", () => {
	it("renders cards without hook-order crashes when entities are absent", () => {
		const { rerender } = renderAurora(
			<div>
				<AuroraAlarmCard
					entityId={"alarm_control_panel.missing" as "alarm_control_panel.home"}
				/>
				<AuroraCoverCard entityId={"" as "cover.test"} />
				<AuroraTimeCard />
				<AuroraNumberCard entityId={"number.missing" as "number.test"} />
			</div>,
			{ entities: [] },
		);

		expect(screen.getByText("Alarm System")).toBeInTheDocument();
		expect(screen.getByText("Disarmed")).toBeInTheDocument();
		expect(screen.getByText("Local Time")).toBeInTheDocument();

		// Switching between missing / timer / populated entity props must not violate React hook ordering
		rerender(
			<div>
				<AuroraAlarmCard
					entityId={"alarm_control_panel.missing" as "alarm_control_panel.home"}
				/>
				<AuroraCoverCard entityId={"cover.living_blinds" as "cover.test"} />
				<AuroraTimeCard entityId={"timer.kitchen" as "timer.test"} />
				<AuroraNumberCard entityId={"" as "number.test"} />
			</div>,
		);

		expect(screen.getByText("Living Blinds")).toBeInTheDocument();
	});

	it("supports Home Assistant 2026 Kelvin color temp attributes and falls back cleanly from mireds", () => {
		const kelvinCaps = getLightCapabilities({
			entity_id: "light.kelvin_lamp",
			state: "on",
			attributes: {
				supported_color_modes: ["color_temp"],
				brightness: 200,
				min_color_temp_kelvin: 2200,
				max_color_temp_kelvin: 6000,
			},
		});

		expect(kelvinCaps.hasColorTemp).toBe(true);
		expect(kelvinCaps.minKelvin).toBe(2200);
		expect(kelvinCaps.maxKelvin).toBe(6000);

		const legacyMiredCaps = getLightCapabilities({
			entity_id: "light.legacy_lamp",
			state: "on",
			attributes: {
				supported_color_modes: ["color_temp"],
				min_mireds: 153,
				max_mireds: 500,
			},
		});

		expect(legacyMiredCaps.hasColorTemp).toBe(true);
		expect(legacyMiredCaps.minKelvin).toBe(2000);
		expect(legacyMiredCaps.maxKelvin).toBe(6536);
	});

	it("forwards target service calls through @hakit/core v6 helpers.callService", async () => {
		const onCallService = vi.fn();
		const { useHass } = await import("@hakit/core");

		renderAurora(
			<AuroraButtonCard
				entityId={"switch.demo" as "switch.test"}
				title="Demo Switch"
			/>,
			{
				entities: [
					{
						entity_id: "switch.demo",
						state: "off",
						attributes: { friendly_name: "Demo Switch" },
					},
				],
				onCallService,
			},
		);

		const label = screen.getByText("Demo Switch");
		fireEvent.pointerDown(label);
		fireEvent.pointerUp(label);

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "switch",
				service: "toggle",
				target: "switch.demo",
			}),
		);

		await useHass.getState().helpers.callService({
			domain: "light",
			service: "turn_on",
			target: "light.demo",
			serviceData: { color_temp_kelvin: 3200 },
		});

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "light",
				service: "turn_on",
				target: "light.demo",
				serviceData: { color_temp_kelvin: 3200 },
			}),
		);
	});
});
