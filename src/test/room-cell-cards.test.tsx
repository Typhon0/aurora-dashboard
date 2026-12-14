import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraSelectCard } from "@/components/aurora/AuroraSelectCard";
import { AuroraTriggerCard } from "@/components/aurora/AuroraTriggerCard";
import { RoomEntityCell } from "@/lib/domainCards";
import { renderAurora } from "./utils/renderAurora";

// The room mapping hands these two cards a `className` that fills the cell:
// `h-full min-h-0` for the select, `h-full aspect-auto` for the trigger. Both
// defaults exist for the standalone grid and must yield to it.
describe("cards in a room cell", () => {
	it("lets a select card drop its 180px floor when the cell is shorter", () => {
		const { container } = renderAurora(
			<AuroraSelectCard
				entityId={"input_select.mode" as never}
				className="h-full min-h-0"
			/>,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "input_select.mode",
						state: "Eco",
						attributes: {
							friendly_name: "HVAC Mode",
							options: ["Eco", "Boost"],
						},
					},
				],
			},
		);

		const card = container.querySelector('[data-slot="card"]');
		expect(card?.className).toContain("min-h-0");
		expect(card?.className).not.toContain("min-h-[180px]");
	});

	it("lets a trigger card take its height from the cell", () => {
		const { container } = renderAurora(
			<AuroraTriggerCard
				domain="script"
				target={"script.night" as never}
				title="Night routine"
				className="h-full aspect-auto"
			/>,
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

		const tile = container.querySelector(".touch-none") as HTMLElement;
		expect(tile).not.toBeNull();
		expect(tile.className).toContain("aspect-auto");
		expect(tile.style.aspectRatio).toBe("");

		// The card still runs the script from its own tile.
		fireEvent.click(tile);
		expect(screen.getByText("Night routine")).toBeInTheDocument();
	});

	it("keeps a cell from stretching its grid row", () => {
		renderAurora(<RoomEntityCell entityId={"select.mode" as never} />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "select.mode",
					state: "Eco",
					attributes: { friendly_name: "HVAC Mode", options: ["Eco", "Boost"] },
				},
			],
		});

		const cell = screen.getByRole("group", { name: "HVAC Mode" });
		expect(cell.className).toContain("overflow-hidden");
		expect(cell.className).toContain("min-h-0");
	});
});
