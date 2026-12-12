import { useHass } from "@hakit/core";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuroraFamilyCard } from "@/components/aurora/AuroraFamilyCard";
import { renderAurora } from "./utils/renderAurora";

// The home coordinates live on the HA config, and selecting them used to return
// a fresh object on every store read: React then re-rendered until #185.
describe("family card", () => {
	afterEach(() => {
		useHass.setState({ config: undefined as never });
		vi.restoreAllMocks();
	});

	it("renders the people at the configured home coordinates", () => {
		useHass.setState({
			config: { latitude: 49.35, longitude: 6.08 } as never,
		});
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});

		renderAurora(
			<AuroraFamilyCard
				people={["person.emma", "person.loic"] as never}
				titleOverride="Family"
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "person.emma",
						state: "home",
						attributes: { friendly_name: "Emma" },
					},
					{
						entity_id: "person.loic",
						state: "home",
						attributes: { friendly_name: "Loic" },
					},
				],
			},
		);

		expect(screen.getByText("Family")).toBeInTheDocument();
		expect(screen.getByText("E")).toBeInTheDocument();
		expect(
			errors.mock.calls.filter((call) =>
				/Maximum update depth/.test(String(call[0])),
			),
		).toEqual([]);
	});
});
