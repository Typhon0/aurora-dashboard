import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraAreaCard } from "@/components/aurora/AuroraAreaCard";
import { renderAurora } from "./utils/renderAurora";

describe("room tiles", () => {
	it("renders a sensor card for a sensor and the tile for a person", () => {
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

		// The sensor card owns its own typography; the person keeps the tile.
		expect(screen.getByText("Température")).toBeInTheDocument();
		expect(screen.getByText("21.4")).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Emma" })).toHaveAttribute(
			"src",
			"/emma.jpg",
		);
	});

	it("draws the ring on a tile fallback that has a scale", () => {
		const { container } = renderAurora(
			<AuroraAreaCard
				title="Buanderie"
				entityIds={["water_heater.ballon"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "water_heater.ballon",
						state: "54",
						attributes: {
							friendly_name: "Ballon",
							device_class: "temperature",
							unit_of_measurement: "°C",
							current_temperature: 54,
						},
					},
				],
			},
		);

		// `water_heater` has no card; the tile keeps its gauge and its probe.
		expect(
			screen.getByRole("button", { name: "Ballon 54°C" }),
		).toBeInTheDocument();
		expect(container.querySelectorAll("circle")).toHaveLength(2);
	});

	it("prints the pill instead of the ring on a tile that asks for one", () => {
		const { container } = renderAurora(
			<AuroraAreaCard
				title="Salon"
				metricStyle="pill"
				entityIds={["water_heater.ballon"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "water_heater.ballon",
						state: "54",
						attributes: {
							friendly_name: "Ballon",
							device_class: "temperature",
							unit_of_measurement: "°C",
						},
					},
				],
			},
		);

		expect(container.querySelectorAll("circle")).toHaveLength(0);
		// Once under the label, once in the pill.
		expect(screen.getAllByText("54°C")).toHaveLength(2);
	});

	it("caps the section at four cards and keeps the rest in the sheet", () => {
		const entityIds = Array.from(
			{ length: 6 },
			(_, index) => `light.lampe_${index}`,
		);
		const { container } = renderAurora(
			<AuroraAreaCard title="Salon" entityIds={entityIds as never} />,
			{
				resetEntities: true,
				entities: entityIds.map((entityId, index) => ({
					entity_id: entityId,
					state: "on",
					attributes: { friendly_name: `Lampe ${index}` },
				})),
			},
		);

		const section = container.querySelector("section") as HTMLElement;
		expect(within(section).getAllByText(/^Lampe \d$/)).toHaveLength(4);
		expect(within(section).queryByText("Lampe 5")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Open Salon" }));

		const sheet = screen.getByRole("dialog", { name: "Salon" });
		expect(within(sheet).getAllByText(/^Lampe \d$/)).toHaveLength(6);
		expect(within(sheet).getByText("Lampe 5")).toBeInTheDocument();
	});

	it("shows a door sensor and its probe on two cards", () => {
		renderAurora(
			<AuroraAreaCard
				title="Cuisine"
				entityIds={
					[
						"binary_sensor.refrigerateur_porte",
						"sensor.refrigerateur_temperature",
					] as never
				}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "binary_sensor.refrigerateur_porte",
						state: "on",
						attributes: {
							friendly_name: "Réfrigérateur",
							device_class: "door",
						},
					},
					{
						entity_id: "sensor.refrigerateur_temperature",
						state: "7",
						attributes: {
							friendly_name: "Température réfrigérateur",
							device_class: "temperature",
							unit_of_measurement: "°C",
						},
					},
				],
			},
		);

		expect(screen.getByText("Réfrigérateur")).toBeInTheDocument();
		expect(screen.getByText("Ouvert")).toBeInTheDocument();
		expect(screen.getByText("Température réfrigérateur")).toBeInTheDocument();
		expect(screen.getByText("7.0")).toBeInTheDocument();
	});

	it("shows a thermostat's own reading on its card", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["climate.radiateur_salon"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "climate.radiateur_salon",
						state: "heat",
						attributes: {
							friendly_name: "Radiateur",
							current_temperature: 20.5,
							temperature: 21,
						},
					},
				],
			},
		);

		expect(screen.getByText(/20.5°/)).toBeInTheDocument();
		expect(screen.getByText("Radiateur")).toBeInTheDocument();
	});

	it("runs a script through the trigger card, labelled with its name", () => {
		renderAurora(
			<AuroraAreaCard title="Salon" entityIds={["script.night"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "script.night",
						state: "off",
						attributes: { friendly_name: "Night routine" },
					},
				],
			},
		);

		expect(screen.getByText("Night routine")).toBeInTheDocument();
		expect(screen.getByText("script")).toBeInTheDocument();
	});

	it("shows the media source and title in a room cell", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["media_player.salon"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "media_player.salon",
						state: "playing",
						attributes: {
							friendly_name: "Séjour",
							app_name: "spotify",
							media_title: "Nightcall",
							media_artist: "Kavinsky",
							media_content_type: "music",
						},
					},
				],
			},
		);

		expect(screen.getByText("Spotify")).toBeInTheDocument();
		expect(screen.getByText("Nightcall")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
	});

	it("skips an entity that no longer exists instead of failing the room", () => {
		renderAurora(
			<AuroraAreaCard
				title="Salon"
				entityIds={["light.lampe_salon", "light.disparue"] as never}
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

		expect(screen.getByText("Lampe")).toBeInTheDocument();
		expect(screen.queryByText("light.disparue")).toBeNull();
	});

	it("never prints a raw option state on a select card", () => {
		renderAurora(
			<AuroraAreaCard
				title="Bureau"
				entityIds={["select.lampe_bureau_power_on_behavior"] as never}
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "select.lampe_bureau_power_on_behavior",
						state: "unknown",
						attributes: {
							friendly_name: "Lampe bureau power-on behavior",
							options: ["on", "off", "unknown"],
						},
					},
				],
			},
		);

		expect(screen.queryByText("unknown")).toBeNull();
		expect(screen.getByText("—")).toBeInTheDocument();
	});

	it("draws a monogram when a person has no picture", () => {
		renderAurora(
			<AuroraAreaCard title="Maison" entityIds={["person.zoe"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "person.zoe",
						state: "home",
						attributes: { friendly_name: "Zoé" },
					},
				],
			},
		);

		expect(screen.getByText("Z")).toBeInTheDocument();
	});

	it("falls back to the monogram when a person's picture fails to load", () => {
		renderAurora(
			<AuroraAreaCard title="Maison" entityIds={["person.emma"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "person.emma",
						state: "home",
						attributes: {
							friendly_name: "Emma",
							entity_picture: "/broken.jpg",
						},
					},
				],
			},
		);

		fireEvent.error(screen.getByRole("img", { name: "Emma" }));
		expect(screen.getByText("E")).toBeInTheDocument();
		expect(screen.queryByRole("img", { name: "Emma" })).toBeNull();
	});
});
