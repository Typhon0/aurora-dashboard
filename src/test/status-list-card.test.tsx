import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraStatusListCard } from "@/components/aurora/AuroraStatusListCard";
import { renderAurora } from "./utils/renderAurora";

describe("status list card", () => {
	it("renders one readable chip per linked entity", () => {
		renderAurora(
			<AuroraStatusListCard
				title="Maison"
				entityIds={
					[
						"alarm_control_panel.home",
						"lock.front_door",
						"light.buffet",
					] as never
				}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "alarm_control_panel.home",
						state: "disarmed",
						attributes: { friendly_name: "Alarme" },
					},
					{
						entity_id: "lock.front_door",
						state: "locked",
						attributes: { friendly_name: "Entrée" },
					},
					{
						entity_id: "light.buffet",
						state: "unavailable",
						attributes: { friendly_name: "Buffet" },
					},
				],
			},
		);

		expect(screen.getByText("Maison")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Entrée Verrouillé" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Buffet Hors ligne" }),
		).toBeInTheDocument();
	});

	it("says when nothing is linked", () => {
		renderAurora(<AuroraStatusListCard entityIds={[]} />, {
			resetEntities: true,
		});

		expect(screen.getByText("No status linked")).toBeInTheDocument();
	});
});
