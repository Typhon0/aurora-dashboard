import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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

		const root = screen
			.getByText("Rien en lecture")
			.closest('[data-slot="card"]');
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

	it("fits a room cell with its source, title and subtitle", () => {
		renderAurora(
			<AuroraMediaPlayerCard
				entityId={"media_player.salon" as never}
				variant="tile"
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
		expect(screen.getByText("Kavinsky")).toBeInTheDocument();
		// One tap target, and it is the transport control, not the whole cell.
		expect(screen.getAllByRole("button")).toHaveLength(1);
		expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
	});

	it("drives the media player from the tile's play button", () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraMediaPlayerCard
				entityId={"media_player.salon" as never}
				variant="tile"
			/>,
			{
				resetEntities: true,
				onCallService,
				entities: [
					{
						entity_id: "media_player.salon",
						state: "playing",
						attributes: { friendly_name: "Séjour", media_title: "Nightcall" },
					},
				],
			},
		);

		fireEvent.click(screen.getByRole("button", { name: "Pause" }));

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "media_player",
				target: "media_player.salon",
			}),
		);
	});

	it("plays from anywhere on the tile, not just the 36px button", () => {
		const onCallService = vi.fn();
		renderAurora(
			<AuroraMediaPlayerCard
				entityId={"media_player.salon" as never}
				variant="tile"
			/>,
			{
				resetEntities: true,
				onCallService,
				entities: [
					{
						entity_id: "media_player.salon",
						state: "playing",
						attributes: { friendly_name: "Séjour", media_title: "Nightcall" },
					},
				],
			},
		);

		fireEvent.click(screen.getByText("Nightcall"));

		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "media_player",
				target: "media_player.salon",
			}),
		);
	});
});
