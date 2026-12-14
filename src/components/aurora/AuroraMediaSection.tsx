import { type EntityName, useEntity, useStore } from "@hakit/core";
import { ChevronRight } from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { resolveHaAssetUrl } from "../../lib/runtimeConfig";
import { cn } from "../../lib/utils";
import { AuroraMediaPlayerCard } from "./AuroraMediaPlayerCard";
import { SectionCellFrame } from "./SectionCellFrame";
import { useSectionEdit } from "./SectionEditContext";

interface AuroraMediaSectionProps {
	/** The media players of the section, in dashboard order. */
	entityIds: EntityName[];
	/** `select.*` holding the room/app that should be shown first. */
	conditionalMediaEntityId?: EntityName;
	/** `sensor.*_playing` streamed by the media server, when present. */
	nowPlayingEntityId?: EntityName;
	/** `sensor.*_artwork` holding the artwork URL of the current session. */
	artworkEntityId?: EntityName;
	/** Identity of the section on the wall, so its players can be dragged out. */
	sectionId?: string;
	className?: string;
}

interface PlayerView {
	id: EntityName;
	name: string;
	appName: string;
	state: string;
}

const PLAYING_STATES = new Set(["playing", "paused"]);

const NONE = "__none__";

const normalize = (value: string): string =>
	value
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.trim();

/**
 * The player a `select` / `sensor` value names: the friendly name or the slug
 * of a player wins over the app it currently plays, so "Salon" never resolves
 * to the kitchen speaker that happens to run Spotify.
 */
export function matchMediaPlayer(
	players: readonly PlayerView[],
	value: string,
): PlayerView | undefined {
	const wanted = normalize(value);
	if (!wanted || wanted === "none" || wanted === "aucun") return undefined;

	const byIdentity = players.find((player) => {
		const name = normalize(player.name);
		const slug = normalize(player.id.split(".")[1] ?? "");
		return name === wanted || slug === wanted;
	});
	if (byIdentity) return byIdentity;

	const byPartial = players.find((player) => {
		const name = normalize(player.name);
		const slug = normalize(player.id.split(".")[1] ?? "");
		return name.includes(wanted) || slug.includes(wanted);
	});
	if (byPartial) return byPartial;

	return players.find((player) => normalize(player.appName) === wanted);
}

/** The player the dashboard should show full width, if any. */
export function selectMediaHero(
	players: readonly PlayerView[],
	conditionalValue: string,
	nowPlayingValue: string,
): PlayerView | undefined {
	if (players.length === 0) return undefined;
	if (PLAYING_STATES.has(normalize(nowPlayingValue))) {
		const active = players.find((player) =>
			PLAYING_STATES.has(normalize(player.state)),
		);
		if (active) return active;
		// The media server plays to a player that does not report `playing`:
		// show the selected one, or the first, rather than an idle grid.
		return matchMediaPlayer(players, conditionalValue) ?? players[0];
	}
	return matchMediaPlayer(players, conditionalValue);
}

const playerSignature = (
	entities: Record<
		string,
		{ state?: string; attributes?: Record<string, unknown> }
	>,
	id: string,
): string => {
	const entity = entities[id];
	return `${id}:${String(entity?.state ?? "")}:${String(
		entity?.attributes?.friendly_name ?? "",
	)}:${String(entity?.attributes?.app_name ?? "")}`;
};

/**
 * The `Média` section: one slide for the session the house is currently
 * playing (Jellyfin or the room picked in `conditional_media`), one slide for
 * the full player list. Both slides are native scroll-snap panels, so the
 * swipe costs the RK3566 no script frame.
 */
export function AuroraMediaSection({
	entityIds,
	conditionalMediaEntityId,
	nowPlayingEntityId,
	artworkEntityId,
	sectionId,
	className,
}: AuroraMediaSectionProps) {
	const editCtx = useSectionEdit();
	const editable = editCtx.isEditMode && sectionId !== undefined;
	const conditional = useEntity(
		(conditionalMediaEntityId ?? `${NONE}.select`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const nowPlaying = useEntity(
		(nowPlayingEntityId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const artwork = useEntity(
		(artworkEntityId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);

	// A primitive signature keeps the list from re-rendering on every unrelated
	// entity update while still reading names and apps without a hook per row.
	const signature = useStore((state) =>
		entityIds.map((id) => playerSignature(state.entities, id)).join("|"),
	);

	const players = useMemo<PlayerView[]>(() => {
		void signature;
		const entities = useStore.getState().entities ?? {};
		return entityIds
			.map((id) => {
				const entity = entities[id];
				if (!entity) return undefined;
				return {
					id,
					name: String(
						entity.attributes.friendly_name ??
							id.split(".")[1]?.replace(/_/g, " ") ??
							id,
					),
					appName: String(entity.attributes.app_name ?? ""),
					state: String(entity.state ?? ""),
				} satisfies PlayerView;
			})
			.filter((player): player is PlayerView => Boolean(player));
	}, [entityIds, signature]);

	const hero = selectMediaHero(
		players,
		String(conditional?.state ?? ""),
		String(nowPlaying?.state ?? ""),
	);

	const trackRef = useRef<HTMLDivElement>(null);
	const [page, setPage] = useState(0);
	const [brokenArtwork, setBrokenArtwork] = useState<string | undefined>(
		undefined,
	);
	const handleScroll = () => {
		const track = trackRef.current;
		if (!track || track.clientWidth === 0) return;
		setPage(Math.round(track.scrollLeft / track.clientWidth));
	};

	const artworkUrl = useMemo(() => {
		const picture = artwork?.attributes.entity_picture;
		if (typeof picture === "string" && picture)
			return resolveHaAssetUrl(picture);
		const state = String(artwork?.state ?? "");
		return /^(?:https?:|data:|\/)/.test(state)
			? resolveHaAssetUrl(state)
			: undefined;
	}, [artwork?.attributes.entity_picture, artwork?.state]);
	const showArtwork = artworkUrl !== undefined && brokenArtwork !== artworkUrl;

	const playing = hero ? PLAYING_STATES.has(normalize(hero.state)) : false;
	const caption = hero
		? [
				hero.appName || hero.name,
				playing ? (hero.state === "paused" ? "En pause" : "En lecture") : "",
			]
				.filter(Boolean)
				.join(" • ")
		: "";

	if (players.length === 0) {
		return (
			<div
				className={cn(
					"flex h-full min-h-0 items-center justify-center rounded-[24px] border border-white/5 bg-zinc-900/40 text-xs italic text-white/40",
					className,
				)}
			>
				Aucun lecteur
			</div>
		);
	}

	const tileOf = (player: PlayerView) => {
		const card = (
			<AuroraMediaPlayerCard
				entityId={player.id}
				variant="tile"
				className="h-full min-h-0"
			/>
		);
		if (!editable || !sectionId) {
			return <Fragment key={player.id}>{card}</Fragment>;
		}
		return (
			<SectionCellFrame
				key={player.id}
				sectionId={sectionId}
				cellKey={player.id}
				entityId={player.id}
				label={player.name}
			>
				{card}
			</SectionCellFrame>
		);
	};

	const grid = (
		<div className="grid h-full min-h-0 grid-cols-2 grid-rows-2 gap-2">
			{players.slice(0, 4).map(tileOf)}
		</div>
	);

	// Edit mode shows every player at once: a hero behind a swipe would hide
	// the tile the user wants to grab.
	if (editable) {
		return <div className={cn("h-full min-h-0", className)}>{grid}</div>;
	}

	return (
		<div className={cn("relative h-full min-h-0", className)}>
			<div
				ref={trackRef}
				onScroll={handleScroll}
				className="flex h-full min-h-0 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] [contain:content] will-change-[scroll-position] [&::-webkit-scrollbar]:hidden"
				data-testid="media-slides"
			>
				<div className="h-full w-full shrink-0 snap-center pr-0.5">
					{hero ? (
						<div className="relative flex h-full min-h-0 flex-col gap-1 overflow-hidden rounded-[24px] bg-zinc-950 ring-1 ring-white/10 ring-inset">
							{showArtwork && (
								<img
									src={artworkUrl}
									alt=""
									aria-hidden="true"
									onError={() => setBrokenArtwork(artworkUrl)}
									className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
								/>
							)}
							<div className="relative min-h-0 flex-1">
								<AuroraMediaPlayerCard
									entityId={hero.id}
									variant="immersive"
									className="h-full min-h-0"
								/>
							</div>
							{caption ? (
								<div
									data-testid="media-caption"
									className="relative flex items-center gap-1 px-3 pb-2 text-[11px] font-medium uppercase tracking-wider text-white/50"
								>
									<ChevronRight className="h-3 w-3" aria-hidden="true" />
									{caption}
								</div>
							) : null}
						</div>
					) : (
						grid
					)}
				</div>

				<div className="h-full w-full shrink-0 snap-center pl-0.5">{grid}</div>
			</div>

			<div className="pointer-events-none absolute inset-x-0 bottom-1 flex justify-center gap-1.5">
				{[0, 1].map((pageIndex) => (
					<span
						key={pageIndex}
						aria-hidden="true"
						className={cn(
							"h-1.5 w-1.5 rounded-full",
							page === pageIndex ? "bg-white/80" : "bg-white/25",
						)}
					/>
				))}
			</div>
		</div>
	);
}
