import { type EntityName, useEntity } from "@hakit/core";
import { Battery, MapPin, Navigation, UserRound } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import MapGL, { Marker } from "react-map-gl/maplibre";
import { formatElapsed } from "../../lib/elapsed";
import { resolveHaAssetUrl } from "../../lib/runtimeConfig";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import "maplibre-gl/dist/maplibre-gl.css";

interface AuroraPersonCardProps {
	entityId: EntityName;
	/** `sensor.<slug>_last_changed`; falls back to the person's own timestamp. */
	lastChangedEntityId?: EntityName;
	/** `device_tracker` carrying the position, when the home has one. */
	trackerEntityId?: EntityName;
	gender?: "m" | "f";
	titleOverride?: string;
	className?: string;
}

/**
 * Dark raster raster fallback, the same cartography the family card uses: no
 * API key, no custom style to maintain, and no WebGL requirement to render.
 */
const FALLBACK_RASTER_STYLE = {
	version: 8 as const,
	sources: {
		osm: {
			type: "raster" as const,
			tiles: ["https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png"],
			tileSize: 256,
		},
	},
	layers: [
		{
			id: "osm",
			type: "raster" as const,
			source: "osm",
		},
	],
};

const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY || "";
const MAP_STYLE = MAPTILER_KEY
	? `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=${MAPTILER_KEY}`
	: FALLBACK_RASTER_STYLE;

const NONE = "__none__";

const haptic = (pattern: number | number[]) => {
	if (typeof navigator !== "undefined") navigator.vibrate?.(pattern);
};

const monogramOf = (name: string): string => {
	const letter = name.trim().charAt(0);
	return letter ? letter.toUpperCase() : "?";
};

const presenceLabel = (state: string, gender?: "m" | "f"): string => {
	const key = state.trim().toLowerCase();
	if (!key || key === "unavailable" || key === "unknown") return "Absent";
	if (key === "home") return gender === "f" ? "Présente" : "Présent";
	if (key === "not_home") return gender === "f" ? "Absente" : "Absent";
	return key.replace(/_/g, " ");
};

/** A timestamp the entity publishes, ignoring a non-date string. */
const timestampOf = (value: unknown): string | undefined => {
	if (typeof value !== "string" || value.trim() === "") return undefined;
	return Number.isNaN(new Date(value).getTime()) ? undefined : value;
};

const asNumber = (value: unknown): number | undefined => {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
};

/**
 * One household member: photo (falling back to a monogram), presence and the
 * time since the last change. The map only appears when the home exposes
 * coordinates, and it degrades to the deepest zoom on the home itself.
 */
export function AuroraPersonCard({
	entityId,
	lastChangedEntityId,
	trackerEntityId,
	gender,
	titleOverride,
	className,
}: AuroraPersonCardProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const lastChanged = useEntity(
		(lastChangedEntityId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const tracker = useEntity(
		(trackerEntityId ?? `${NONE}.device_tracker`) as EntityName,
		{
			returnNullIfNotFound: true,
		},
	);

	const [open, setOpen] = useState(false);
	const [brokenPhoto, setBrokenPhoto] = useState<string | undefined>(undefined);
	const [now, setNow] = useState(() => Date.now());

	// The badge is a duration: it has to keep counting between two updates of
	// the entity, without a per-second render on the kiosk.
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);

	const attributes = (entity?.attributes ?? {}) as Record<string, unknown>;
	const name =
		titleOverride ??
		(typeof attributes.friendly_name === "string"
			? attributes.friendly_name
			: entityId.split(".")[1]?.replace(/_/g, " ") || "Personne");
	const state = String(entity?.state ?? "");
	const label = presenceLabel(state, gender);
	const isHome = state.trim().toLowerCase() === "home";

	const picture =
		typeof attributes.entity_picture === "string" && attributes.entity_picture
			? resolveHaAssetUrl(attributes.entity_picture)
			: undefined;
	const showPhoto = Boolean(picture) && brokenPhoto !== picture;

	// `sensor.<person>_last_changed` publishes the timestamp as its state; its
	// own `last_changed` is when Home Assistant last reloaded the sensor.
	const since =
		timestampOf(lastChanged?.state) ??
		timestampOf(lastChanged?.last_changed) ??
		timestampOf(entity?.last_changed);
	const elapsed = since ? formatElapsed(since, now) : "";

	const position = useMemo(() => {
		const latitude = asNumber(tracker?.attributes.latitude);
		const longitude = asNumber(tracker?.attributes.longitude);
		if (latitude === undefined || longitude === undefined) return undefined;
		return { latitude, longitude };
	}, [tracker?.attributes.latitude, tracker?.attributes.longitude]);

	const battery = asNumber(tracker?.attributes.battery_level);
	const zone =
		typeof attributes.zone === "string"
			? attributes.zone
			: typeof tracker?.attributes.zone === "string"
				? (tracker?.attributes.zone as string)
				: undefined;

	return (
		<>
			<motion.div
				whileTap={{ scale: 0.97 }}
				onClick={() => {
					haptic(10);
					setOpen(true);
				}}
				onContextMenu={(e) => {
					e.preventDefault();
					setOpen(true);
				}}
				className={cn(
					"relative flex h-full min-h-0 w-full cursor-pointer flex-col justify-between overflow-hidden p-4 select-none",
					"rounded-[24px] bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					className,
				)}
			>
				<div className="relative z-10 flex items-start justify-between gap-2">
					{showPhoto ? (
						<img
							src={picture}
							alt={name}
							onError={() => setBrokenPhoto(picture)}
							className="h-10 w-10 rounded-full object-cover ring-1 ring-white/15"
						/>
					) : (
						<span
							aria-hidden="true"
							className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white/80 ring-1 ring-white/10"
						>
							{monogramOf(String(name))}
						</span>
					)}
					{elapsed ? (
						<span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white/70">
							{elapsed}
						</span>
					) : (
						<UserRound
							className="h-4 w-4 shrink-0 text-zinc-600"
							aria-hidden="true"
						/>
					)}
				</div>

				<div className="relative z-10 mt-auto min-h-0 overflow-hidden">
					<div className="truncate text-sm font-medium text-white/90">
						{name}
					</div>
					<div
						className={cn(
							"flex items-center gap-1 truncate text-xs font-medium",
							isHome ? "text-emerald-400" : "text-zinc-400",
						)}
					>
						<MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
						{label}
					</div>
				</div>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="gap-0 overflow-hidden rounded-[36px] border border-white/10 bg-[#161618]/95 p-0 text-zinc-100 sm:max-w-[420px]"
				>
					<DialogHeader className="items-center px-6 pt-8 pb-4 text-center">
						<DialogTitle className="text-xl font-semibold tracking-tight">
							{name}
						</DialogTitle>
						<DialogDescription className="text-xs text-zinc-500">
							{`${label}${elapsed ? ` • depuis ${elapsed}` : ""}`}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 px-6 pb-8">
						<div className="relative h-48 overflow-hidden rounded-2xl border border-white/5 bg-zinc-950">
							{position ? (
								<MapGL
									initialViewState={{
										longitude: position.longitude,
										latitude: position.latitude,
										zoom: 13,
									}}
									mapStyle={MAP_STYLE}
									attributionControl={false}
									style={{ position: "absolute", inset: 0 }}
								>
									<Marker
										longitude={position.longitude}
										latitude={position.latitude}
									>
										<span className="block h-3 w-3 rounded-full bg-emerald-400 ring-4 ring-emerald-400/25" />
									</Marker>
								</MapGL>
							) : (
								<div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_60%,rgba(255,255,255,0.06),transparent_70%)] text-xs text-zinc-500">
									Position inconnue
								</div>
							)}
						</div>

						<div className="grid grid-cols-2 gap-3">
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									<Navigation className="h-3 w-3" /> Zone
								</div>
								<div className="mt-1 truncate text-sm font-semibold text-white">
									{zone ?? "—"}
								</div>
							</div>
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									<Battery className="h-3 w-3" /> Batterie
								</div>
								<div className="mt-1 text-sm font-semibold text-white">
									{battery === undefined ? "—" : `${Math.round(battery)}%`}
								</div>
							</div>
						</div>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
