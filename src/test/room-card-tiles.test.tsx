import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { renderAurora } from "./utils/renderAurora";

describe("room tiles", () => {
	it("draws a ring for a numeric sensor and a photo for a person", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["sensor.salon_temp", "person.emma"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "sensor.salon_temp",
						state: "21.4",
						attributes: {
							friendly_name: "Température",
							device_class: "temperature",
							unit_of_measurement: "°C",
						},
					},
					{
						entity_id: "person.emma",
						state: "home",
						last_changed: "2026-12-11T17:00:00Z",
						attributes: {
							friendly_name: "Emma",
							entity_picture: "/emma.jpg",
						},
					},
				],
			},
		);

		expect(screen.getByText("21.4°C")).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Emma" })).toHaveAttribute(
			"src",
			"/emma.jpg",
		);
		expect(screen.getByLabelText(/Température 21.4°C/)).toBeInTheDocument();
	});

	it("omits the ring when the entity has no scale", () => {
		const { container } = renderAurora(
			<AuroraAreaCard
				title="Bureau"
				entityIds={["sensor.desktop_status"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "sensor.desktop_status",
						state: "idle",
						attributes: {
							friendly_name: "Statut",
							device_class: "enum",
						},
					},
				],
			},
		);

		expect(screen.getByLabelText("Statut Idle")).toBeInTheDocument();
		expect(container.querySelectorAll("circle")).toHaveLength(0);
	});
});
