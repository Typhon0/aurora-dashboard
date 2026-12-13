import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AuroraCarView } from "@/components/aurora/AuroraCarView";
import { renderAurora } from "./utils/renderAurora";

it("asks for a vehicle card when nothing is linked", () => {
	renderAurora(<AuroraCarView onClose={() => {}} />);

	expect(
		screen.getByText("No vehicle linked. Add a Vehicle card first."),
	).toBeInTheDocument();
	expect(screen.getByRole("button", { name: /Dashboard/ })).toBeInTheDocument();
});

it("resolves live vehicle lock and opens Controls drawer cleanly", () => {
	vi.stubGlobal("navigator", { hardwareConcurrency: 8 });
	renderAurora(
		<AuroraCarView onClose={() => {}} vehicleEntityId="lock.demo_car" />,
		{
			entities: [
				{
					entity_id: "lock.demo_car",
					state: "locked",
					attributes: { friendly_name: "Demo Car" },
				},
				{
					entity_id: "sensor.demo_car_battery",
					state: "82",
					attributes: { unit_of_measurement: "%" },
				},
			],
		},
	);

	fireEvent.click(screen.getByRole("button", { name: /Controls/i }));
	expect(screen.getByText("Vehicle Controls")).toBeInTheDocument();
	expect(screen.getByRole("button", { name: /^Unlock$/i })).toBeEnabled();
	vi.unstubAllGlobals();
});
