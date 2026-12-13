import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuroraActionBarCard } from "@/components/aurora/AuroraActionBarCard";
import { renderAurora } from "./utils/renderAurora";

describe("action bar card", () => {
	it("runs a script and a scene from their chips", () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraActionBarCard
				entityIds={["script.movie_time", "scene.good_night"] as never}
			/>,
			{
				resetEntities: true,
				onCallService,
				entities: [
					{
						entity_id: "script.movie_time",
						state: "off",
						attributes: { friendly_name: "Film du soir" },
					},
					{
						entity_id: "scene.good_night",
						state: "scening",
						attributes: { friendly_name: "Bonne nuit" },
					},
				],
			},
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Film du soir Lancer" }),
		);
		// @hakit snake-cases the method name before it reaches the socket.
		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "script",
				service: "turnOn",
				target: "script.movie_time",
			}),
		);

		fireEvent.click(screen.getByRole("button", { name: "Bonne nuit Activer" }));
		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "scene",
				service: "turnOn",
				target: "scene.good_night",
			}),
		);
	});

	it("disables a chip whose script is gone", () => {
		renderAurora(
			<AuroraActionBarCard entityIds={["script.absence"] as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "script.absence",
						state: "unavailable",
						attributes: { friendly_name: "Absence" },
					},
				],
			},
		);

		expect(
			screen.getByRole("button", { name: "Absence Hors ligne" }),
		).toBeDisabled();
	});
});
