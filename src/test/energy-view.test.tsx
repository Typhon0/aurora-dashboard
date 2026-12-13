import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AuroraEnergyView } from "../components/aurora/AuroraEnergyView";
import { ENERGY_CONFIG_STORAGE_KEY } from "../lib/energyConfig";
import { renderAurora } from "./utils/renderAurora";

describe("AuroraEnergyView live configuration", () => {
	beforeEach(() => {
		localStorage.removeItem(ENERGY_CONFIG_STORAGE_KEY);
	});

	it("shows unconfigured CTA without fabricated values and persists selected sensors + tariffs", async () => {
		renderAurora(<AuroraEnergyView onClose={() => {}} />, {
			entities: [
				{
					entity_id: "sensor.grid_power",
					state: "650",
					attributes: {
						friendly_name: "Grid Power",
						unit_of_measurement: "W",
					},
				},
				{
					entity_id: "sensor.grid_energy_today",
					state: "10",
					attributes: {
						friendly_name: "Grid Energy Today",
						unit_of_measurement: "kWh",
					},
				},
			],
		});

		expect(
			screen.getByText("No energy sensors configured"),
		).toBeInTheDocument();
		expect(screen.getByText("€0.00")).toBeInTheDocument();

		fireEvent.click(
			screen.getAllByRole("button", { name: "Configure Energy Sensors" })[0],
		);

		const powerSelect = await screen.findByLabelText("Grid Power (W / kW)");
		fireEvent.change(powerSelect, {
			target: { value: "sensor.grid_power" },
		});

		const energySelect = screen.getByLabelText("Grid Energy (kWh / Wh)");
		fireEvent.change(energySelect, {
			target: { value: "sensor.grid_energy_today" },
		});

		fireEvent.click(screen.getByRole("button", { name: "Save Configuration" }));

		expect(
			screen.queryByText("No energy sensors configured"),
		).not.toBeInTheDocument();
		expect(screen.getAllByText("650").length).toBeGreaterThanOrEqual(1);
		// 10 kWh * default €0.25/kWh = €2.50
		expect(screen.getByText("€2.50")).toBeInTheDocument();
	});
});
