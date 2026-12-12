import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { renderAurora } from "./utils/renderAurora";

describe("room status line", () => {
	it("shows the heating status and opens the room sheet", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				subtitle="Ambiance & chauffage"
				statusEntityId={"schedule.salon" as never}
				targetEntityId={"sensor.consigne_salon" as never}
				entityIds={["light.lampe_salon"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "schedule.salon",
						state: "on",
						attributes: { friendly_name: "Chauffage salon" },
					},
					{
						entity_id: "sensor.consigne_salon",
						state: "19",
						attributes: {
							friendly_name: "Consigne salon",
							unit_of_measurement: "°C",
						},
					},
					{
						entity_id: "light.lampe_salon",
						state: "on",
						attributes: { friendly_name: "Lampe salon" },
					},
				],
			},
		);

		expect(
			screen.getByText("Consigne 19°C • planning actif"),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Open Salon" }));
		expect(screen.getByRole("dialog", { name: "Salon" })).toBeInTheDocument();
	});

	it("keeps a plain room header when nothing is linked", () => {
		renderAurora(
			<AuroraAreaCard title="Bureau" entityIds={["light.x"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "light.x",
						state: "off",
						attributes: { friendly_name: "Bureau" },
					},
				],
			},
		);

		expect(screen.queryByText(/planning/i)).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Open Bureau" }),
		).toBeInTheDocument();
	});
});
