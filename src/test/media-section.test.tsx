import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	AuroraMediaSection,
	matchMediaPlayer,
	selectMediaHero,
} from "@/components/aurora/AuroraMediaSection";
import { renderAurora } from "./utils/renderAurora";

const player = (overrides: {
	id: string;
	name: string;
	app?: string;
	state?: string;
}) => ({
	id: overrides.id as never,
	name: overrides.name,
	appName: overrides.app ?? "",
	state: overrides.state ?? "idle",
});

const entities = [
	{
		entity_id: "media_player.salon",
		state: "playing",
		attributes: {
			friendly_name: "Séjour",
			app_name: "Netflix",
			media_title: "Nightcall",
			media_artist: "Kavinsky",
			media_content_type: "music",
		},
	},
	{
		entity_id: "media_player.cuisine",
		state: "idle",
		attributes: { friendly_name: "Cuisine", app_name: "Spotify" },
	},
	{
		entity_id: "select.conditional_media",
		state: "Cuisine",
		attributes: {
			friendly_name: "Conditional Media",
			options: ["Salon", "Cuisine", "Spotify", "Aucun"],
		},
	},
	{
		entity_id: "sensor.jellyfin_playing",
		state: "idle",
		attributes: { friendly_name: "Jellyfin" },
	},
	{
		entity_id: "sensor.sejour_artwork",
		state: "http://demo.internal/artwork.jpg",
		attributes: { friendly_name: "Séjour Artwork" },
	},
];

describe("matchMediaPlayer", () => {
	const players = [
		player({ id: "media_player.salon", name: "Séjour", app: "Netflix" }),
		player({ id: "media_player.cuisine", name: "Cuisine", app: "Spotify" }),
	];

	it("matches a friendly name, a slug or an app", () => {
		expect(matchMediaPlayer(players, "Séjour")?.id).toBe("media_player.salon");
		expect(matchMediaPlayer(players, "cuisine")?.id).toBe(
			"media_player.cuisine",
		);
		expect(matchMediaPlayer(players, "Netflix")?.id).toBe("media_player.salon");
	});

	it("ignores an empty or neutral value", () => {
		expect(matchMediaPlayer(players, "")).toBeUndefined();
		expect(matchMediaPlayer(players, "Aucun")).toBeUndefined();
		expect(matchMediaPlayer(players, "unknown")).toBeUndefined();
	});
});

describe("selectMediaHero", () => {
	const players = [
		player({ id: "media_player.salon", name: "Séjour", state: "playing" }),
		player({ id: "media_player.cuisine", name: "Cuisine" }),
	];

	it("prefers the playing session over the conditional selector", () => {
		expect(selectMediaHero(players, "Cuisine", "playing")?.id).toBe(
			"media_player.salon",
		);
	});

	it("falls back to the conditional selector when nothing plays", () => {
		expect(selectMediaHero(players, "Cuisine", "idle")?.id).toBe(
			"media_player.cuisine",
		);
	});

	it("shows the selected player when the media server plays elsewhere", () => {
		const idle = [
			player({ id: "media_player.salon", name: "Séjour" }),
			player({ id: "media_player.cuisine", name: "Cuisine" }),
		];
		expect(selectMediaHero(idle, "Cuisine", "playing")?.id).toBe(
			"media_player.cuisine",
		);
		expect(selectMediaHero(idle, "", "playing")?.id).toBe("media_player.salon");
	});

	it("has no hero without a player", () => {
		expect(selectMediaHero([], "Cuisine", "playing")).toBeUndefined();
	});
});

describe("AuroraMediaSection", () => {
	it("shows the session the conditional selector picked", () => {
		renderAurora(
			<AuroraMediaSection
				entityIds={["media_player.salon", "media_player.cuisine"] as never}
				conditionalMediaEntityId={"select.conditional_media" as never}
				nowPlayingEntityId={"sensor.jellyfin_playing" as never}
				artworkEntityId={"sensor.sejour_artwork" as never}
			/>,
			{ entities, resetEntities: true },
		);

		// The selected player is idle: its app is named, not its playback state.
		expect(screen.getByTestId("media-caption")).toHaveTextContent("Spotify");
		expect(screen.getByTestId("media-caption")).not.toHaveTextContent(
			"En lecture",
		);
		// Both slides exist, for the native swipe.
		expect(screen.getByTestId("media-slides").children).toHaveLength(2);
	});

	it("switches to the media server session when it plays", () => {
		renderAurora(
			<AuroraMediaSection
				entityIds={["media_player.salon", "media_player.cuisine"] as never}
				conditionalMediaEntityId={"select.conditional_media" as never}
				nowPlayingEntityId={"sensor.jellyfin_playing" as never}
			/>,
			{
				entities: entities.map((item) =>
					item.entity_id === "sensor.jellyfin_playing"
						? { ...item, state: "playing" }
						: item,
				),
				resetEntities: true,
			},
		);

		expect(screen.getByTestId("media-caption")).toHaveTextContent(
			"Netflix • En lecture",
		);
	});

	it("falls back to the 2×2 player grid without conditional entities", () => {
		renderAurora(
			<AuroraMediaSection
				entityIds={["media_player.salon", "media_player.cuisine"] as never}
			/>,
			{
				entities: entities.map((item) =>
					item.entity_id === "media_player.salon"
						? { ...item, state: "idle" }
						: item,
				),
				resetEntities: true,
			},
		);

		// Both slides carry the grid, so each player is drawn twice.
		expect(screen.getAllByText("Séjour")).toHaveLength(2);
		expect(screen.getAllByText("Cuisine")).toHaveLength(2);
		expect(screen.queryByText(/En lecture/)).toBeNull();
	});

	it("draws up to four players per slide", () => {
		const many = Array.from({ length: 6 }, (_, index) => ({
			entity_id: `media_player.room_${index}`,
			state: "idle",
			attributes: { friendly_name: `Pièce ${index}` },
		}));
		renderAurora(
			<AuroraMediaSection
				entityIds={many.map((item) => item.entity_id) as never}
			/>,
			{ entities: many, resetEntities: true },
		);

		expect(screen.getAllByText("Pièce 0")).toHaveLength(2);
		expect(screen.queryByText("Pièce 4")).toBeNull();
	});

	it("says so when a section has no player at all", () => {
		renderAurora(<AuroraMediaSection entityIds={[]} />, {
			resetEntities: true,
			entities,
		});

		expect(screen.getByText("Aucun lecteur")).toBeInTheDocument();
		expect(screen.queryByTestId("media-slides")).toBeNull();
	});
});
