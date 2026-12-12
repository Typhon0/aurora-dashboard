import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraMediaPlayerCard } from "@/components/aurora/AuroraMediaPlayerCard";
import { renderAurora } from "./utils/renderAurora";

// Card's base class is `flex flex-col`, and `flex` alone does not reset the
// direction: the cover stacked above the text and pushed it out of the tile,
// leaving an empty box on the wall.
describe("media player card", () => {
	it("puts the cover and the text side by side", () => {
		renderAurora(
			<AuroraMediaPlayerCard entityId={"media_player.salon" as never} />,
			{
				resetEntities: true,
				entities: [
					{
						entity_id: "media_player.salon",
						state: "off",
						attributes: { friendly_name: "Séjour" },
					},
				],
			},
		);

		const root = screen.getByText("Not Playing").closest('[data-slot="card"]');
		expect(root?.className).toContain("flex-row");
		expect(screen.getByText("Séjour")).toBeInTheDocument();
	});

	it("labels the app with its brand, not the raw integration value", () => {
		renderAurora(
			<AuroraMediaPlayerCard
				entityId={"media_player.salon" as never}
				variant="immersive"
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
							media_content_type: "music",
						},
					},
				],
			},
		);

		expect(screen.getByText("Spotify")).toBeInTheDocument();
		expect(screen.queryByText("spotify")).toBeNull();
	});
});
