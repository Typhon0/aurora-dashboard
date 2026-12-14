import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { AuroraRoomSheet } from "@/components/aurora/AuroraRoomSheet";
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
		expect(screen.getByText("Allumé")).toBeInTheDocument();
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

		// An unavailable sensor says so in the dashboard vocabulary, not `--`.
		expect(screen.getByText("Hors ligne")).toBeInTheDocument();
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

		const lamp = screen.getByText("Lampe");
		fireEvent.pointerDown(lamp, { button: 0 });
		fireEvent.pointerUp(lamp, { button: 0 });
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

describe("section header visibility", () => {
	const light = {
		entity_id: "light.lampe_salon",
		state: "on",
		attributes: { friendly_name: "Lampe" },
	};
	const heating = [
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
	];

	it("hides the title alone", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				subtitle="Ambiance & chauffage"
				showTitle={false}
				entityIds={["light.lampe_salon"] as never}
			/>,
			{ resetEntities: true, entities: [light] },
		);

		expect(screen.queryByText("Salon")).toBeNull();
		expect(screen.getByText("Ambiance & chauffage")).toBeInTheDocument();
		// The header still opens the sheet, named after what is left of it.
		expect(
			screen.getByRole("button", { name: "Open Ambiance & chauffage" }),
		).toBeInTheDocument();
	});

	it("hides the subtitle alone", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				subtitle="Ambiance & chauffage"
				showSubtitle={false}
				entityIds={["light.lampe_salon"] as never}
			/>,
			{ resetEntities: true, entities: [light] },
		);

		expect(screen.getByText("Salon")).toBeInTheDocument();
		expect(screen.queryByText("Ambiance & chauffage")).toBeNull();
	});

	it("hides the heating line alone", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				subtitle="Ambiance & chauffage"
				statusEntityId={"schedule.salon" as never}
				targetEntityId={"sensor.consigne_salon" as never}
				showStatus={false}
				entityIds={["light.lampe_salon"] as never}
			/>,
			{ resetEntities: true, entities: [light, ...heating] },
		);

		expect(screen.getByText("Salon")).toBeInTheDocument();
		expect(screen.getByText("Ambiance & chauffage")).toBeInTheDocument();
		expect(screen.queryByText(/Consigne 19°C/)).toBeNull();
	});

	it("collapses the header and its top gap when every part is hidden", () => {
		const { container } = renderAurora(
			<AuroraAreaCard
				title="Salon"
				subtitle="Ambiance & chauffage"
				statusEntityId={"schedule.salon" as never}
				targetEntityId={"sensor.consigne_salon" as never}
				showTitle={false}
				showSubtitle={false}
				showStatus={false}
				entityIds={["light.lampe_salon"] as never}
			/>,
			{ resetEntities: true, entities: [light, ...heating] },
		);

		// No title row, no orphan chevron: the cards own the whole section.
		expect(screen.queryByText("Salon")).toBeNull();
		expect(screen.queryByText("Ambiance & chauffage")).toBeNull();
		expect(screen.queryByRole("button", { name: /^Open / })).toBeNull();

		const body = container.querySelector("section > div");
		expect(body?.className).toContain("flex-1");
		expect(body?.className).not.toContain("mt-4");
	});

	it("keeps the top gap only while a header is drawn", () => {
		const { container } = renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["light.lampe_salon"] as never}
			/>,
			{ resetEntities: true, entities: [light] },
		);

		expect(container.querySelector("section > div")?.className).toContain(
			"mt-4",
		);
	});

	it("opens the section editor from the room sheet gear", () => {
		const onEditSection = vi.fn();
		const onOpenChange = vi.fn();
		renderAurora(
			<AuroraRoomSheet
				open
				onOpenChange={onOpenChange}
				title="Salon"
				subtitle="Ambiance & chauffage"
				entityIds={["light.lampe_salon"] as never}
				onEditSection={onEditSection}
			/>,
			{ resetEntities: true, entities: [light] },
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Configurer la section" }),
		);

		expect(onOpenChange).toHaveBeenCalledWith(false);
		expect(onEditSection).toHaveBeenCalledTimes(1);
	});
});
