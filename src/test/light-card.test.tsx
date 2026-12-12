import { describe, expect, it, vi } from "vitest";
import { AuroraLightCard } from "@/components/aurora/AuroraLightCard";
import { renderAurora } from "./utils/renderAurora";

const caps = vi.hoisted(() => ({
	getLightCapabilities: vi.fn(() => ({
		hasBrightness: true,
		hasColor: false,
		hasColorTemp: true,
		hasEffects: false,
		minKelvin: 2200,
		maxKelvin: 6000,
	})),
}));
vi.mock("@/lib/lightCapabilities", () => caps);

describe("light card capabilities", () => {
	it("reads capabilities through the shared helper", () => {
		renderAurora(<AuroraLightCard entityId={"light.lamp" as never} />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "light.lamp",
					state: "on",
					attributes: {
						friendly_name: "Lamp",
						brightness: 180,
						supported_color_modes: ["color_temp"],
					},
				},
			],
		});
		expect(caps.getLightCapabilities).toHaveBeenCalledWith(
			expect.objectContaining({ entity_id: "light.lamp" }),
		);
	});
});
