import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuroraBinarySensorCard } from "@/components/aurora/AuroraBinarySensorCard";
import { renderAurora } from "./utils/renderAurora";

describe("binary sensor time since", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("uses the entity timestamp, not attributes", () => {
		vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
		renderAurora(
			<AuroraBinarySensorCard entityId={"binary_sensor.front_door"} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "binary_sensor.front_door",
						state: "off",
						last_changed: "2026-12-11T10:00:00Z",
						attributes: { friendly_name: "Front Door" },
					},
				],
			},
		);
		expect(screen.getByText("2h")).toBeInTheDocument();
	});
});
