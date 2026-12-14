import { type EntityName, useEntity, useService } from "@hakit/core";
import type { HassEntity } from "home-assistant-js-websocket";
import {
	BellOff,
	Cast,
	Minus,
	Pause,
	Play,
	Plus,
	RotateCcw,
	SkipBack,
	SkipForward,
	Timer,
	Volume2,
} from "lucide-react";
import { motion } from "motion/react";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { resolveHaAssetUrl } from "../../lib/runtimeConfig";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Slider } from "../ui/slider";

interface AuroraNestHubCardProps {
	/** Any entity of the display: its player, its timers or its alarms. */
	entityId: EntityName;
	mediaPlayerEntityId?: EntityName;
	timersEntityId?: EntityName;
	alarmsEntityId?: EntityName;
	alarmVolumeEntityId?: EntityName;
	dndSwitchEntityId?: EntityName;
	rebootButtonEntityId?: EntityName;
	titleOverride?: string;
	className?: string;
}

const NONE = "__none__";

/** Words Google Home appends to each reading of one display. */
const HUB_SUFFIX =
	/\s+(?:timers?|minuteurs?|alarms?|alarmes?|alarm\s+volume|do\s+not\s+disturb)$/i;

const PLAYING_STATES = new Set(["playing", "buffering", "on"]);
const ACTIVE_MEDIA_STATES = new Set([
	"playing",
	"paused",
	"buffering",
	"on",
	"idle",
]);
const MEDIA_TITLE_STATES = new Set(["playing", "paused", "buffering"]);
const TIMER_ACTIVE_STATES = new Set(["set", "ringing", "active", "running"]);

const ALARM_VOLUME_STEP = 5;

const haptic = (pattern: number | number[]) => {
	if (typeof navigator !== "undefined") navigator.vibrate?.(pattern);
};

const normalize = (value: string): string =>
	value
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");

const asNumber = (value: unknown): number | undefined => {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
};

/** An ISO timestamp, ignoring the counters and placeholders a state can hold. */
const timestampOf = (value: unknown): number | undefined => {
	if (typeof value !== "string") return undefined;
	if (!/^\d{4}-\d{2}-\d{2}T/.test(value.trim())) return undefined;
	const parsed = new Date(value).getTime();
	return Number.isNaN(parsed) ? undefined : parsed;
};

/** A duration, either as seconds or as the `HH:MM:SS` Google Home prints. */
const secondsOf = (value: unknown): number | undefined => {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const parts = value.trim().split(":");
		if (parts.length >= 2) {
			const numbers = parts.map((part) => Number.parseFloat(part));
			if (numbers.every((part) => Number.isFinite(part))) {
				return numbers.reduce((total, part) => total * 60 + part, 0);
			}
			return undefined;
		}
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
};

const statusOf = (value: unknown): string =>
	typeof value === "string" ? value.trim().toLowerCase() : "";

const pad = (value: number): string => String(value).padStart(2, "0");

/** `09:42`, or `1:09:42` once an hour is left. */
const formatCountdown = (totalSeconds: number): string => {
	const seconds = Math.max(0, Math.round(totalSeconds));
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = seconds % 60;
	return hours > 0
		? `${hours}:${pad(minutes)}:${pad(rest)}`
		: `${pad(minutes)}:${pad(rest)}`;
};

const formatClock = (timestamp: number): string => {
	const date = new Date(timestamp);
	return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

interface HubTimer {
	id: string;
	label?: string;
	status: string;
	endsAt?: number;
	secondsLeft?: number;
}

/** The timers of a display, from its list or from the state it publishes. */
function readTimers(entity: HassEntity | undefined): HubTimer[] {
	if (!entity) return [];
	const attributes = entity.attributes as Record<string, unknown>;
	const list = Array.isArray(attributes.timers) ? attributes.timers : [];
	const timers: HubTimer[] = [];
	for (const [index, item] of list.entries()) {
		if (!item || typeof item !== "object") continue;
		const entry = item as Record<string, unknown>;
		timers.push({
			id: String(entry.timer_id ?? entry.id ?? `timer-${index}`),
			label: typeof entry.label === "string" ? entry.label : undefined,
			status: statusOf(entry.status),
			endsAt:
				timestampOf(entry.fire_time) ??
				timestampOf(entry.local_time_iso) ??
				timestampOf(entry.expected_fire_time),
			secondsLeft:
				secondsOf(entry.remaining) ?? secondsOf(entry.remaining_time),
		});
	}
	if (timers.length > 0) return timers;

	// A hub that only publishes the fire time in its state: the countdown is
	// still real, so the tile keeps showing it.
	const endsAt = timestampOf(entity.state);
	if (endsAt) {
		return [
			{
				id: "state",
				status: statusOf(attributes.next_timer_status) || "set",
				endsAt,
			},
		];
	}
	return [];
}

interface HubAlarm {
	id: string;
	label?: string;
	status: string;
	firesAt?: number;
	localTime?: string;
}

/** The scheduled alarms of a display. */
function readAlarms(entity: HassEntity | undefined): HubAlarm[] {
	if (!entity) return [];
	const attributes = entity.attributes as Record<string, unknown>;
	const list = Array.isArray(attributes.alarms) ? attributes.alarms : [];
	const alarms: HubAlarm[] = [];
	for (const [index, item] of list.entries()) {
		if (!item || typeof item !== "object") continue;
		const entry = item as Record<string, unknown>;
		alarms.push({
			id: String(entry.alarm_id ?? entry.id ?? `alarm-${index}`),
			label: typeof entry.label === "string" ? entry.label : undefined,
			status: statusOf(entry.status),
			firesAt:
				timestampOf(entry.fire_time) ??
				timestampOf(entry.local_time_iso) ??
				timestampOf(entry.expected_fire_time),
			localTime:
				typeof entry.local_time === "string" ? entry.local_time : undefined,
		});
	}
	return alarms;
}

const isTimerActivelyRunning = (timer: HubTimer): boolean =>
	TIMER_ACTIVE_STATES.has(timer.status);

/** Seconds a timer has left, from its fire time or its own remaining field. */
const secondsLeft = (timer: HubTimer, now: number): number | undefined => {
	if (timer.endsAt !== undefined) {
		return Math.max(0, (timer.endsAt - now) / 1000);
	}
	return timer.secondsLeft;
};

/** The display's own name, with the trailing role word Google Home adds. */
function cleanTitle(...candidates: (string | undefined)[]): string {
	for (const candidate of candidates) {
		if (typeof candidate !== "string") continue;
		const cleaned = candidate.replace(HUB_SUFFIX, "").trim();
		if (cleaned) return cleaned;
	}
	return "Nest Hub";
}

type HubRole =
	| "media_player"
	| "timers"
	| "alarms"
	| "alarm_volume"
	| "do_not_disturb"
	| "reboot"
	| "unknown";

/** Which part of a display the primary entity is, from its name alone. */
function roleOf(entityId: EntityName): HubRole {
	const [domain, slug = ""] = entityId.split(".");
	if (domain === "media_player") return "media_player";
	const key = normalize(slug);
	if (domain === "sensor" && /_timers?$/.test(key)) return "timers";
	if (domain === "sensor" && /_alarms?$/.test(key)) return "alarms";
	if (/_alarm_volume$/.test(key)) return "alarm_volume";
	if (/_do_not_disturb$/.test(key)) return "do_not_disturb";
	if (/_reboot$/.test(key)) return "reboot";
	return "unknown";
}

/**
 * One Google Nest Hub / smart display: its timers, its alarms, the player and
 * the settings Google Home derives from the same device. Any of them can be the
 * primary entity, and a missing partner only removes a section.
 */
export const AuroraNestHubCard = memo(function AuroraNestHubCard({
	entityId,
	mediaPlayerEntityId,
	timersEntityId,
	alarmsEntityId,
	alarmVolumeEntityId,
	dndSwitchEntityId,
	rebootButtonEntityId,
	titleOverride,
	className,
}: AuroraNestHubCardProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const mediaPartner = useEntity(
		(mediaPlayerEntityId ?? `${NONE}.media_player`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const timersPartner = useEntity(
		(timersEntityId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const alarmsPartner = useEntity(
		(alarmsEntityId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const alarmVolumePartner = useEntity(
		(alarmVolumeEntityId ?? `${NONE}.number`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const dndPartner = useEntity(
		(dndSwitchEntityId ?? `${NONE}.switch`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const rebootPartner = useEntity(
		(rebootButtonEntityId ?? `${NONE}.button`) as EntityName,
		{ returnNullIfNotFound: true },
	);

	const media = useService("media_player");
	const numbers = useService("number");
	const switches = useService("switch");
	const buttons = useService("button");

	const [open, setOpen] = useState(false);
	const [now, setNow] = useState(() => Date.now());
	const [brokenArtwork, setBrokenArtwork] = useState<string | undefined>(
		undefined,
	);
	// A drag only settles on release: one service call per gesture, not one per
	// pointer move.
	const [volumeDraft, setVolumeDraft] = useState<number | undefined>(undefined);
	const [alarmVolumeDraft, setAlarmVolumeDraft] = useState<number | undefined>(
		undefined,
	);

	const role = roleOf(entityId);
	const mediaPlayer =
		mediaPartner ?? (role === "media_player" ? entity : undefined) ?? undefined;
	const timersEntity =
		timersPartner ?? (role === "timers" ? entity : undefined) ?? undefined;
	const alarmsEntity =
		alarmsPartner ?? (role === "alarms" ? entity : undefined) ?? undefined;
	const alarmVolumeEntity =
		alarmVolumePartner ??
		(role === "alarm_volume" ? entity : undefined) ??
		undefined;
	const dndEntity =
		dndPartner ?? (role === "do_not_disturb" ? entity : undefined) ?? undefined;
	const rebootEntity =
		rebootPartner ?? (role === "reboot" ? entity : undefined) ?? undefined;

	const timerList = useMemo(() => readTimers(timersEntity), [timersEntity]);
	const alarmList = useMemo(() => readAlarms(alarmsEntity), [alarmsEntity]);

	const activeTimers = timerList.filter(isTimerActivelyRunning);
	// A paused timer is not counting down, but it is still on the wall.
	const listedTimers = timerList.filter(
		(timer) => isTimerActivelyRunning(timer) || timer.status === "paused",
	);
	const runningTimer = activeTimers.find((timer) => timer.status !== "ringing");
	const ringingTimer = activeTimers.find((timer) => timer.status === "ringing");
	// A ringing timer has nothing left to count: the tick only exists while a
	// countdown is actually running, so an idle hub never re-renders.
	const ticking = activeTimers.some(
		(timer) => timer.endsAt !== undefined || timer.secondsLeft !== undefined,
	);

	useEffect(() => {
		if (!ticking) return;
		const tick = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(tick);
	}, [ticking]);

	const mediaTitle =
		typeof mediaPlayer?.attributes.media_title === "string"
			? mediaPlayer.attributes.media_title
			: undefined;
	const appName =
		typeof mediaPlayer?.attributes.app_name === "string"
			? mediaPlayer.attributes.app_name
			: undefined;
	const mediaState = statusOf(mediaPlayer?.state);
	const isPlaying = PLAYING_STATES.has(mediaState);
	const mediaIsActive = ACTIVE_MEDIA_STATES.has(mediaState);
	// An idle display is resumable, but it has nothing to show yet.
	const showsMedia = MEDIA_TITLE_STATES.has(mediaState);
	const rawArtwork =
		typeof mediaPlayer?.attributes.entity_picture === "string"
			? mediaPlayer.attributes.entity_picture
			: undefined;
	const artwork = rawArtwork ? resolveHaAssetUrl(rawArtwork) : undefined;
	const showArtwork = Boolean(artwork) && brokenArtwork !== artwork;

	const volumeLevel = asNumber(mediaPlayer?.attributes.volume_level);
	const volumePercent =
		volumeLevel === undefined ? undefined : Math.round(volumeLevel * 100);

	const dndOn = statusOf(dndEntity?.state) === "on";
	const alarmVolumeValue = asNumber(alarmVolumeEntity?.state);
	const alarmVolumeUnit =
		typeof alarmVolumeEntity?.attributes.unit_of_measurement === "string"
			? alarmVolumeEntity.attributes.unit_of_measurement
			: "%";

	// A hub publishes every stored alarm, including the ones switched off.
	const listedAlarms = alarmList.filter(
		(alarm) => alarm.status !== "none" && alarm.status !== "disabled",
	);

	const nextAlarm = listedAlarms
		.slice()
		.sort((a, b) => (a.firesAt ?? 0) - (b.firesAt ?? 0))[0];

	const alarmClock = nextAlarm?.firesAt
		? formatClock(nextAlarm.firesAt)
		: nextAlarm?.localTime;

	const title = cleanTitle(
		titleOverride,
		typeof mediaPlayer?.attributes.friendly_name === "string"
			? mediaPlayer.attributes.friendly_name
			: undefined,
		typeof entity?.attributes.friendly_name === "string"
			? entity.attributes.friendly_name
			: undefined,
	);

	const remaining = runningTimer ? secondsLeft(runningTimer, now) : undefined;

	const readout = ringingTimer
		? "Sonnerie !"
		: remaining !== undefined && remaining > 0
			? formatCountdown(remaining)
			: showsMedia && mediaTitle
				? mediaTitle
				: nextAlarm && alarmClock
					? `Alarme ${alarmClock}`
					: "Aucun minuteur";

	/** Ten characters covers `09:42` and `1:05:30`, and nothing else. */
	const longReadout = readout.length > 10;

	const subtitle = dndOn
		? "DND activé"
		: showsMedia && appName
			? appName
			: (runningTimer?.label ?? ringingTimer?.label ?? "Prêt");

	const accent =
		activeTimers.length > 0 ? "#ffd60a" : isPlaying ? "#30d158" : "#5e5ce6";

	const togglePlayback = useCallback(
		async (event?: React.MouseEvent) => {
			event?.stopPropagation();
			if (!mediaPlayer) return;
			haptic(10);
			try {
				const target = mediaPlayer.entity_id as EntityName;
				if (isPlaying) await media.mediaPause({ target });
				else await media.mediaPlay({ target });
			} catch {
				toast.error("Lecture non modifiée");
			}
		},
		[media, mediaPlayer, isPlaying],
	);

	const skipTrack = useCallback(
		async (direction: "next" | "previous") => {
			if (!mediaPlayer) return;
			haptic(10);
			const target = mediaPlayer.entity_id as EntityName;
			try {
				if (direction === "next") await media.mediaNextTrack({ target });
				else await media.mediaPreviousTrack({ target });
			} catch {
				toast.error("Piste non changée");
			}
		},
		[media, mediaPlayer],
	);

	const writeVolume = useCallback(
		async (percent: number) => {
			if (!mediaPlayer) return;
			const clamped = Math.min(100, Math.max(0, Math.round(percent)));
			haptic(10);
			try {
				await media.volumeSet({
					target: mediaPlayer.entity_id as EntityName,
					serviceData: { volume_level: clamped / 100 },
				});
			} catch {
				toast.error("Volume non appliqué");
			}
		},
		[media, mediaPlayer],
	);

	const writeAlarmVolume = useCallback(
		async (value: number) => {
			if (!alarmVolumeEntity) return;
			const clamped = Math.min(100, Math.max(0, Math.round(value)));
			haptic(10);
			try {
				await numbers.setValue({
					target: alarmVolumeEntity.entity_id as EntityName,
					serviceData: { value: String(clamped) },
				});
			} catch {
				toast.error("Volume d'alarme non appliqué");
			}
		},
		[numbers, alarmVolumeEntity],
	);

	const toggleDnd = useCallback(async () => {
		if (!dndEntity) return;
		haptic(10);
		try {
			await switches.toggle({ target: dndEntity.entity_id as EntityName });
		} catch {
			toast.error("Ne pas déranger non modifié");
		}
	}, [switches, dndEntity]);

	const reboot = useCallback(async () => {
		if (!rebootEntity) return;
		haptic([10, 30, 10]);
		try {
			await buttons.press({ target: rebootEntity.entity_id as EntityName });
			toast.success("Redémarrage demandé");
		} catch {
			toast.error("Redémarrage refusé");
		}
	}, [buttons, rebootEntity]);

	const hasDeviceControls = Boolean(
		alarmVolumeEntity || dndEntity || rebootEntity,
	);

	return (
		<>
			<motion.div
				whileTap={{ scale: 0.97 }}
				onClick={() => {
					haptic(10);
					setOpen(true);
				}}
				onContextMenu={(event) => {
					event.preventDefault();
					setOpen(true);
				}}
				className={cn(
					"relative flex h-full min-h-0 w-full cursor-pointer flex-col justify-between overflow-hidden p-4 select-none",
					"rounded-[24px] bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					className,
				)}
			>
				<div
					className="pointer-events-none absolute inset-0"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${accent}22 0%, transparent 70%)`,
					}}
				/>

				<div className="relative z-10 flex items-start justify-between gap-2">
					<div className="flex min-w-0 items-start gap-2">
						<Cast
							className="mt-0.5 h-5 w-5 shrink-0"
							style={{ color: accent }}
							aria-hidden="true"
						/>
						<span className="line-clamp-2 min-w-0 text-xs font-medium leading-tight text-zinc-400">
							{title}
						</span>
					</div>

					{activeTimers.length > 0 ? (
						<span
							className="flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-200"
							aria-label={`${activeTimers.length} minuteur actif`}
						>
							<Timer className="h-3 w-3" aria-hidden="true" />
							{activeTimers.length}
						</span>
					) : dndOn ? (
						<span
							className="flex shrink-0 items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-200"
							aria-label="Ne pas déranger actif"
						>
							<BellOff className="h-3 w-3" aria-hidden="true" />
						</span>
					) : mediaPlayer && mediaIsActive ? (
						<button
							type="button"
							onClick={(event) => void togglePlayback(event)}
							aria-label={isPlaying ? "Pause" : "Lecture"}
							className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 active:scale-95"
						>
							{isPlaying ? (
								<Pause className="h-3.5 w-3.5" aria-hidden="true" />
							) : (
								<Play className="h-3.5 w-3.5" aria-hidden="true" />
							)}
						</button>
					) : (
						<Cast
							className="h-4 w-4 shrink-0 text-zinc-600"
							aria-hidden="true"
						/>
					)}
				</div>

				<div className="relative z-10 mt-auto min-h-0 overflow-hidden">
					<div
						className={cn(
							// A countdown reads at display size; a phrase ("Aucun
							// minuteur") or a media title needs prose that fits a 1×1
							// tile instead of truncating to "Aucun minu...".
							longReadout
								? "line-clamp-2 text-base font-medium leading-snug"
								: "truncate text-2xl font-light tracking-tight",
							ringingTimer ? "text-rose-300" : "text-white/90",
						)}
					>
						{readout}
					</div>
					<div className="truncate text-xs font-medium text-zinc-400">
						{subtitle}
					</div>
				</div>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="gap-0 overflow-hidden rounded-[36px] border border-white/10 bg-[#161618]/95 p-0 text-zinc-100 sm:max-w-[440px]"
				>
					<DialogHeader className="px-6 pt-8 pb-4 text-center">
						<DialogTitle className="text-xl font-semibold tracking-tight">
							{title}
						</DialogTitle>
						<DialogDescription className="text-xs text-zinc-500">
							{subtitle}
						</DialogDescription>
					</DialogHeader>

					<div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 pb-8 [contain:content]">
						{mediaPlayer && (
							<section className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="flex items-center gap-3">
									{showArtwork ? (
										<img
											src={artwork}
											alt={mediaTitle ?? title}
											onError={() => setBrokenArtwork(artwork)}
											className="h-14 w-14 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
										/>
									) : (
										<span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/10">
											<Cast
												className="h-5 w-5 text-zinc-400"
												aria-hidden="true"
											/>
										</span>
									)}
									<div className="min-w-0">
										<div className="truncate text-sm font-semibold text-white">
											{mediaTitle ?? title}
										</div>
										<div className="truncate text-xs text-zinc-400">
											{appName ?? "Média"}
										</div>
										<div className="truncate text-[11px] uppercase tracking-widest text-zinc-500">
											{mediaState || "—"}
										</div>
									</div>
								</div>

								<div className="mt-4 flex items-center justify-center gap-4">
									<button
										type="button"
										onClick={() => void skipTrack("previous")}
										aria-label="Précédent"
										className="flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-white/80 transition-colors hover:bg-white/10 active:scale-95"
									>
										<SkipBack className="h-4 w-4" aria-hidden="true" />
									</button>
									<button
										type="button"
										onClick={() => void togglePlayback()}
										aria-label={isPlaying ? "Pause" : "Lecture"}
										className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black transition-transform active:scale-95"
									>
										{isPlaying ? (
											<Pause className="h-5 w-5" aria-hidden="true" />
										) : (
											<Play className="h-5 w-5" aria-hidden="true" />
										)}
									</button>
									<button
										type="button"
										onClick={() => void skipTrack("next")}
										aria-label="Suivant"
										className="flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-white/80 transition-colors hover:bg-white/10 active:scale-95"
									>
										<SkipForward className="h-4 w-4" aria-hidden="true" />
									</button>
								</div>

								<div className="mt-4">
									<div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-zinc-500">
										<span className="flex items-center gap-1.5">
											<Volume2 className="h-3 w-3" aria-hidden="true" />
											Volume
										</span>
										<span className="tabular-nums text-zinc-400">
											{volumePercent === undefined ? "—" : `${volumePercent}%`}
										</span>
									</div>
									<Slider
										className="mt-3"
										value={[volumeDraft ?? volumePercent ?? 0]}
										min={0}
										max={100}
										step={1}
										disabled={volumePercent === undefined}
										onValueChange={([value]) => setVolumeDraft(value)}
										onValueCommit={([value]) => {
											setVolumeDraft(undefined);
											if (value !== undefined) void writeVolume(value);
										}}
									/>
								</div>
							</section>
						)}

						{timersEntity && (
							<section className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									<Timer className="h-3 w-3" aria-hidden="true" />
									Minuteurs
								</div>
								{listedTimers.length === 0 ? (
									<p className="mt-2 text-sm font-semibold text-white">
										Aucun minuteur actif
									</p>
								) : (
									<ul className="mt-2 space-y-2">
										{listedTimers.map((timer) => {
											const left = secondsLeft(timer, now);
											return (
												<li
													key={timer.id}
													className="flex items-center justify-between gap-3"
												>
													<span className="truncate text-sm text-white/90">
														{timer.label ?? timer.id}
													</span>
													<span
														className={cn(
															"shrink-0 text-sm font-semibold tabular-nums",
															timer.status === "ringing"
																? "text-rose-300"
																: "text-zinc-300",
														)}
													>
														{timer.status === "ringing"
															? "Sonnerie !"
															: left === undefined
																? "—"
																: formatCountdown(left)}
													</span>
												</li>
											);
										})}
									</ul>
								)}
							</section>
						)}

						{alarmsEntity && (
							<section className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									<BellOff className="h-3 w-3" aria-hidden="true" />
									Alarmes
								</div>
								{listedAlarms.length === 0 ? (
									<p className="mt-2 text-sm font-semibold text-white">
										Aucune alarme programmée
									</p>
								) : (
									<ul className="mt-2 space-y-2">
										{listedAlarms.map((alarm) => (
											<li
												key={alarm.id}
												className="flex items-center justify-between gap-3"
											>
												<span className="truncate text-sm text-white/90">
													{alarm.label ?? alarm.id}
												</span>
												<span className="shrink-0 text-sm font-semibold tabular-nums text-zinc-300">
													{alarm.firesAt
														? formatClock(alarm.firesAt)
														: (alarm.localTime ?? "—")}
												</span>
											</li>
										))}
									</ul>
								)}
							</section>
						)}

						{hasDeviceControls && (
							<section className="space-y-3 rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									Réglages de l'écran
								</div>

								{alarmVolumeEntity && (
									<div>
										<div className="flex items-center justify-between">
											<span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
												<Volume2 className="h-3 w-3" aria-hidden="true" />
												Volume d'alarme
											</span>
											<span className="text-xs font-semibold tabular-nums text-white">
												{alarmVolumeValue === undefined
													? "—"
													: `${alarmVolumeValue}${alarmVolumeUnit}`}
											</span>
										</div>
										<div className="mt-2 flex items-center gap-2">
											<button
												type="button"
												aria-label="Volume alarme -"
												onClick={() =>
													void writeAlarmVolume(
														(alarmVolumeValue ?? 0) - ALARM_VOLUME_STEP,
													)
												}
												className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 active:scale-95"
											>
												<Minus className="h-3.5 w-3.5" aria-hidden="true" />
											</button>
											<Slider
												className="flex-1"
												value={[alarmVolumeDraft ?? alarmVolumeValue ?? 0]}
												min={0}
												max={100}
												step={1}
												disabled={alarmVolumeValue === undefined}
												onValueChange={([value]) => setAlarmVolumeDraft(value)}
												onValueCommit={([value]) => {
													setAlarmVolumeDraft(undefined);
													if (value !== undefined) void writeAlarmVolume(value);
												}}
											/>
											<button
												type="button"
												aria-label="Volume alarme +"
												onClick={() =>
													void writeAlarmVolume(
														(alarmVolumeValue ?? 0) + ALARM_VOLUME_STEP,
													)
												}
												className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 active:scale-95"
											>
												<Plus className="h-3.5 w-3.5" aria-hidden="true" />
											</button>
										</div>
									</div>
								)}

								<div className="flex flex-wrap gap-2">
									{dndEntity && (
										<button
											type="button"
											onClick={() => void toggleDnd()}
											aria-label="Ne pas déranger"
											aria-pressed={dndOn}
											className={cn(
												"flex flex-1 items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-semibold transition-all active:scale-95",
												dndOn
													? "border-indigo-500/40 bg-indigo-500/15 text-indigo-200"
													: "border-white/10 bg-white/5 text-white hover:bg-white/10",
											)}
										>
											<BellOff className="h-4 w-4" aria-hidden="true" />
											{dndOn ? "DND activé" : "Ne pas déranger"}
										</button>
									)}
									{rebootEntity && (
										<button
											type="button"
											onClick={() => void reboot()}
											aria-label="Redémarrer"
											className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-white/10 active:scale-95"
										>
											<RotateCcw className="h-4 w-4" aria-hidden="true" />
											Redémarrer
										</button>
									)}
								</div>
							</section>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
});
