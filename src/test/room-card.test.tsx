import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { renderAurora } from "./utils/renderAurora";

describe("room card", () => {
	it("shows the room header and a real card per entity", () => {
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
						attributes: {
							friendly_name: "Lampe",
							brightness: 180,
							supported_color_modes: ["brightness"],
						},
					},
					{
						entity_id: "sensor.salon_temp",
						state: "21.4",
						attributes: {
							friendly_name: "Température",
							device_class: "temperature",
							unit_of_measurement: "°C",
						},
					},
				],
			},
		);

		expect(screen.getByText("Salon")).toBeInTheDocument();
		expect(screen.getByText("Ambiance & chauffage")).toBeInTheDocument();
		// The light card, not a generic tile: it reports its own state.
		expect(screen.getByText("Lampe")).toBeInTheDocument();
		expect(screen.getByText("On")).toBeInTheDocument();
		// The sensor card prints the measurement with its own typography.
		expect(screen.getByText("Température")).toBeInTheDocument();
		expect(screen.getByText("21.4")).toBeInTheDocument();
	});

	it("leaves the frame to the cards, so a room is not a card of cards", () => {
		const { container } = renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["light.lampe_salon"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "light.lampe_salon",
						state: "on",
						attributes: { friendly_name: "Lampe" },
					},
				],
			},
		);

		const section = container.querySelector("section");
		// No border, no padding, no radius, no blur of its own: the four cards
		// are the only surface, grouped by the header alone.
		expect(section?.className).not.toMatch(/\bborder\b/);
		expect(section?.className).not.toMatch(/\bp-5\b/);
		expect(section?.className).not.toMatch(/backdrop-blur/);
		expect(section?.getAttribute("style") ?? "").not.toContain("border-radius");
		// Two fixed rows keep a one-entity room at half height.
		expect(section?.querySelector(".grid")?.className).toContain("grid-rows-2");
	});

	it("toggles a light from the keyboard", async () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["light.lampe_salon"] as never}
			/>,
			{
				resetEntities: true,
				onCallService,
				entities: [
					{
						entity_id: "light.lampe_salon",
						state: "on",
						attributes: {
							friendly_name: "Lampe",
							brightness: 180,
							supported_color_modes: ["brightness"],
						},
					},
				],
			},
		);

		fireEvent.keyDown(screen.getByRole("group", { name: "Lampe" }), {
			key: "Enter",
		});

		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "light",
					service: "toggle",
					target: "light.lampe_salon",
				}),
			),
		);
	});

	it("opens a sensor from the keyboard", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["sensor.salon_temp"] as never}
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
				],
			},
		);

		fireEvent.keyDown(screen.getByRole("group", { name: "Température" }), {
			key: " ",
		});

		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("does not print a raw integration state", () => {
		renderAurora(
			<AuroraAreaCard title="Salon" entityIds={["sensor.ghost"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "sensor.ghost",
						state: "unavailable",
						attributes: { friendly_name: "Sonde" },
					},
				],
			},
		);

		expect(screen.getByText("--")).toBeInTheDocument();
		expect(screen.queryByText("unavailable")).toBeNull();
	});

	it("toggles a light but leaves a sensor alone", async () => {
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
						attributes: {
							friendly_name: "Lampe",
							brightness: 180,
							supported_color_modes: ["brightness"],
						},
					},
					{
						entity_id: "sensor.salon_temp",
						state: "21.4",
						attributes: {
							friendly_name: "Température",
							device_class: "temperature",
							unit_of_measurement: "°C",
						},
					},
				],
			},
		);

		fireEvent.pointerUp(screen.getByText("Lampe"));
		await waitFor(() =>
			expect(onCallService).toHaveBeenCalledWith(
				expect.objectContaining({
					domain: "light",
					service: "toggle",
					target: "light.lampe_salon",
				}),
			),
		);

		onCallService.mockClear();
		// A sensor opens its history; it has no service to call.
		fireEvent.click(screen.getByText("Température"));
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(onCallService).not.toHaveBeenCalled();
	});
});
