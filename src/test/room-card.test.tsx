import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { renderAurora } from "./utils/renderAurora";

describe("room card", () => {
	it("shows the room header and a tile per entity", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				subtitle="Ambiance & chauffage"
				entityIds={["light.lampe_salon", "sensor.salon_temp"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "light.lampe_salon",
						state: "on",
						attributes: { friendly_name: "Lampe" },
					},
					{
						entity_id: "sensor.salon_temp",
						state: "21.4",
						attributes: {
							friendly_name: "Température",
							unit_of_measurement: "°C",
						},
					},
				],
			},
		);

		expect(screen.getByText("Salon")).toBeInTheDocument();
		expect(screen.getByText("Ambiance & chauffage")).toBeInTheDocument();
		expect(screen.getByText("Lampe")).toBeInTheDocument();
		expect(screen.getByText("On")).toBeInTheDocument();
		expect(screen.getByText("21.4°C")).toBeInTheDocument();
	});

	it("does not print a raw integration state", () => {
		renderAurora(
			<AuroraAreaCard title="Salon" entityIds={["light.ghost"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "light.ghost",
						state: "unavailable",
						attributes: { friendly_name: "Ampoule" },
					},
				],
			},
		);

		expect(screen.getByText("Offline")).toBeInTheDocument();
		expect(screen.queryByText("unavailable")).toBeNull();
	});

	it("toggles a light but leaves a sensor alone", () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["light.lampe_salon", "sensor.salon_temp"] as never}
			/>,
			{
				resetEntities: true,
				onCallService,
				entities: [
					{
						entity_id: "light.lampe_salon",
						state: "on",
						attributes: { friendly_name: "Lampe" },
					},
					{
						entity_id: "sensor.salon_temp",
						state: "21.4",
						attributes: { friendly_name: "Température" },
					},
				],
			},
		);

		fireEvent.click(screen.getByText("Lampe"));
		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				service: "toggle",
				target: "light.lampe_salon",
			}),
		);

		onCallService.mockClear();
		fireEvent.click(screen.getByText("Température"));
		expect(onCallService).not.toHaveBeenCalled();
	});
});
