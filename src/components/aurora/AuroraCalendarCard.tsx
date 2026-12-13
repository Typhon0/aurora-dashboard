import { type EntityName, useEntity, useHass, useService } from "@hakit/core";
import { addDays, format, isSameDay, startOfMonth } from "date-fns";
import {
	Calendar as CalendarIcon,
	Clock,
	MapPin,
	RefreshCw,
	Video,
} from "lucide-react";
import {
	motion,
	type PanInfo,
	useMotionValue,
	useTransform,
} from "motion/react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { Calendar } from "../ui/calendar";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { AuroraCard } from "./base/AuroraCard";

interface AuroraCalendarCardProps {
	entity?: EntityName;
	entityId?: EntityName;
	className?: string;
	titleOverride?: string;
}

type EventTone = "indigo" | "emerald" | "amber";

interface CalendarEvent {
	id: string;
	title: string;
	start: Date;
	end: Date;
	location?: string;
	description?: string;
	tone: EventTone;
}

const EVENT_TONE_CLASSES: Record<
	EventTone,
	{
		card: string;
		bar: string;
		text: string;
		dot: string;
		gradient: string;
	}
> = {
	indigo: {
		card: "bg-indigo-500/10 border-indigo-500/25 hover:bg-indigo-500/20",
		bar: "bg-indigo-500",
		text: "text-indigo-200",
		dot: "bg-indigo-500",
		gradient: "from-indigo-500/30 via-transparent to-transparent",
	},
	emerald: {
		card: "bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/20",
		bar: "bg-emerald-500",
		text: "text-emerald-200",
		dot: "bg-emerald-500",
		gradient: "from-emerald-500/30 via-transparent to-transparent",
	},
	amber: {
		card: "bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/20",
		bar: "bg-amber-500",
		text: "text-amber-200",
		dot: "bg-amber-500",
		gradient: "from-amber-500/30 via-transparent to-transparent",
	},
};

const TONES: EventTone[] = ["indigo", "emerald", "amber"];

interface RawHaEvent {
	uid?: string;
	id?: string | number;
	summary?: string;
	title?: string;
	description?: string;
	location?: string;
	start?: string | { dateTime?: string; date?: string };
	end?: string | { dateTime?: string; date?: string };
}

function parseHaDate(
	raw: string | { dateTime?: string; date?: string } | undefined,
): Date | null {
	if (!raw) return null;
	const value = typeof raw === "string" ? raw : raw.dateTime || raw.date;
	if (!value) return null;
	const parsed = new Date(value);
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const hapticLight = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(10);
};
const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};
const hapticTick = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(5);
};

const EventRow = ({
	event,
	compact = false,
}: {
	event: CalendarEvent;
	compact?: boolean;
}) => {
	const durationHours = Math.max(
		0.5,
		Math.round(
			((event.end.getTime() - event.start.getTime()) / 3600_000) * 10,
		) / 10,
	);
	const tone = EVENT_TONE_CLASSES[event.tone];

	return (
		<div className={cn("flex gap-4 group relative", compact ? "py-2" : "py-3")}>
			<div className="flex flex-col items-center w-12 shrink-0 pt-1">
				<span
					className={cn(
						"text-xs font-semibold",
						compact ? "text-zinc-400" : "text-white",
					)}
				>
					{format(event.start, "h:mm")}
				</span>
				<span className="text-[10px] text-zinc-500 uppercase">
					{format(event.start, "a")}
				</span>
				{!compact && (
					<div className="w-0.5 flex-1 bg-white/5 mt-2 group-last:hidden" />
				)}
			</div>

			<div
				className={cn(
					"flex-1 rounded-xl border transition-colors duration-200 relative overflow-hidden",
					tone.card,
					compact ? "p-2" : "p-3",
				)}
			>
				<div className={cn("absolute left-0 top-0 bottom-0 w-1", tone.bar)} />

				<div className="ml-2">
					<h4
						className={cn(
							"font-medium text-white truncate",
							compact ? "text-xs" : "text-sm",
						)}
					>
						{event.title}
					</h4>
					<div className="flex items-center gap-3 mt-1">
						<span
							className={cn(
								"text-[10px] opacity-80 flex items-center gap-1",
								tone.text,
							)}
						>
							<Clock className="w-3 h-3" />
							{durationHours}h
						</span>
						{event.location && !compact && (
							<span className="text-[10px] text-zinc-400 flex items-center gap-1 truncate">
								{event.location.includes("Zoom") ? (
									<Video className="w-3 h-3" />
								) : (
									<MapPin className="w-3 h-3" />
								)}
								{event.location}
							</span>
						)}
					</div>
				</div>
			</div>
		</div>
	);
};

export const AuroraCalendarCard: React.FC<AuroraCalendarCardProps> = ({
	entity,
	entityId,
	className,
	titleOverride,
}) => {
	const targetEntity = entity ?? entityId;
	const calendarEntity = useEntity(
		(targetEntity ?? "__none__.calendar") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const calendarSvc = useService("calendar");
	const callApi = useHass((s) => s.helpers.callApi);

	const calendarLabel =
		titleOverride || calendarEntity?.attributes?.friendly_name || "Calendar";

	const [open, setOpen] = useState(false);
	const [isPressed, setIsPressed] = useState(false);
	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const [tileEvents, setTileEvents] = useState<CalendarEvent[]>([]);
	const [monthEvents, setMonthEvents] = useState<CalendarEvent[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [selectedDate, setSelectedDate] = useState<Date | undefined>(
		new Date(),
	);
	const modalReqId = useRef(0);
	const tileReqId = useRef(0);

	const fetchWindow = useCallback(
		async (anchorDate: Date): Promise<CalendarEvent[]> => {
			if (!targetEntity) return [];
			const windowStart = startOfMonth(anchorDate);
			const windowEnd = addDays(windowStart, 45);
			const startIso = windowStart.toISOString();
			const endIso = windowEnd.toISOString();

			let rawList: RawHaEvent[] = [];
			const svcRes = await calendarSvc.getEvents<
				Record<string, { events?: RawHaEvent[] }>
			>({
				target: targetEntity,
				serviceData: { start_date_time: startIso, end_date_time: endIso },
				returnResponse: true,
			});
			const svcEvents = svcRes?.response?.[targetEntity]?.events;
			if (Array.isArray(svcEvents)) {
				rawList = svcEvents;
			} else if (callApi) {
				const restRes = await callApi<RawHaEvent[]>(
					`/calendars/${targetEntity}?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`,
				);
				if (restRes.status === "success" && Array.isArray(restRes.data)) {
					rawList = restRes.data;
				}
			}

			const parsed: CalendarEvent[] = [];
			rawList.forEach((raw, idx) => {
				const start = parseHaDate(raw.start);
				if (!start) return;
				const end =
					parseHaDate(raw.end) ?? new Date(start.getTime() + 3600_000);
				parsed.push({
					id: String(raw.uid ?? raw.id ?? `${start.toISOString()}-${idx}`),
					title: raw.summary || raw.title || "Untitled event",
					start,
					end,
					location: raw.location,
					description: raw.description,
					tone: TONES[idx % TONES.length],
				});
			});

			parsed.sort((a, b) => a.start.getTime() - b.start.getTime());
			return parsed;
		},
		[targetEntity, calendarSvc, callApi],
	);

	const loadEvents = useCallback(
		async (anchorDate: Date) => {
			const reqId = ++modalReqId.current;
			if (!targetEntity) {
				setMonthEvents([]);
				return;
			}
			setLoading(true);
			setError(null);
			try {
				const parsed = await fetchWindow(anchorDate);
				if (reqId !== modalReqId.current) return;
				setMonthEvents(parsed);
			} catch (err) {
				if (reqId !== modalReqId.current) return;
				// Some calendar integrations expose a state but no event API; Home
				// Assistant answers 404 and the tile should say so plainly.
				const message =
					err instanceof Error
						? err.message
						: typeof err === "string"
							? err
							: "";
				setError(
					/not found|404/i.test(message)
						? "This calendar does not provide events"
						: message || "Unable to load calendar events",
				);
			} finally {
				if (reqId === modalReqId.current) {
					setLoading(false);
				}
			}
		},
		[targetEntity, fetchWindow],
	);

	// Keep the tile's upcoming events anchored to today so browsing months in the
	// modal never clobbers the tile preview.
	useEffect(() => {
		const reqId = ++tileReqId.current;
		if (!targetEntity) {
			setTileEvents([]);
			return;
		}
		fetchWindow(new Date())
			.then((parsed) => {
				if (reqId === tileReqId.current) {
					setTileEvents(parsed);
				}
			})
			.catch(() => {
				// Errors are surfaced via loadEvents when opening/loading the modal
			});
	}, [targetEntity, fetchWindow]);

	useEffect(() => {
		void loadEvents(selectedDate ?? new Date());
	}, [loadEvents, selectedDate]);

	const [eventIndex, setEventIndex] = useState(0);
	const y = useMotionValue(0);
	const opacity = useTransform(y, [-50, 0, 50], [0, 1, 0]);
	const scale = useTransform(y, [-50, 0, 50], [0.9, 1, 0.9]);

	const upcomingEvents = useMemo(() => {
		const now = Date.now();
		const todayOnly = tileEvents.filter((e) => isSameDay(e.start, new Date()));
		if (todayOnly.length > 0) return todayOnly;
		return tileEvents.filter((e) => e.end.getTime() >= now).slice(0, 5);
	}, [tileEvents]);

	const currentEvent = upcomingEvents[eventIndex] || upcomingEvents[0];

	const handleTouchStart = () => {
		setIsPressed(true);
		longPressTimer.current = setTimeout(() => {
			setOpen(true);
			hapticSuccess();
			setIsPressed(false);
		}, 500);
	};

	const handleTouchEnd = () => {
		if (longPressTimer.current) {
			clearTimeout(longPressTimer.current);
			longPressTimer.current = null;
		}
		setIsPressed(false);
	};

	const handleDragEnd = (_event: unknown, info: PanInfo) => {
		if (info.offset.y < -30) {
			if (eventIndex < upcomingEvents.length - 1) {
				setEventIndex((i) => i + 1);
				hapticTick();
			}
		} else if (info.offset.y > 30) {
			if (eventIndex > 0) {
				setEventIndex((i) => i - 1);
				hapticTick();
			}
		}
	};

	const selectedEvents = useMemo(() => {
		if (!selectedDate) return [];
		return monthEvents.filter((e) => isSameDay(e.start, selectedDate));
	}, [selectedDate, monthEvents]);

	return (
		<>
			<motion.div
				initial={{ opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				className="relative h-full"
				onTouchStart={handleTouchStart}
				onTouchEnd={handleTouchEnd}
				onMouseDown={handleTouchStart}
				onMouseUp={handleTouchEnd}
				onMouseLeave={handleTouchEnd}
			>
				<AuroraCard
					className={cn(
						"relative flex flex-col p-0 cursor-pointer overflow-hidden group select-none touch-none",
						"min-h-[180px] rounded-[24px]",
						"bg-zinc-900/40 backdrop-blur-3xl",
						"ring-1 ring-white/10 ring-inset border border-white/5",
						"shadow-xl shadow-black/20",
						isPressed
							? "scale-[0.98]"
							: "hover:bg-zinc-900/50 active:scale-[0.98]",
						"transition-all duration-200",
						className,
					)}
					onClick={() => {
						if (!isPressed) {
							setOpen(true);
							hapticLight();
						}
					}}
				>
					{currentEvent && (
						<div
							className={cn(
								"absolute inset-0 opacity-20 transition-colors duration-500 bg-gradient-to-br",
								EVENT_TONE_CLASSES[currentEvent.tone].gradient,
							)}
						/>
					)}

					<div className="px-5 pt-5 flex justify-between items-start z-10">
						<div className="flex flex-col">
							<span className="text-red-500 font-bold text-xs uppercase tracking-wider">
								{format(new Date(), "EEEE")}
							</span>
							<span className="text-4xl font-thin text-white tracking-tight -ml-0.5">
								{format(new Date(), "d")}
							</span>
						</div>
						<div className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
							<CalendarIcon className="w-4 h-4 text-white/70" />
						</div>
					</div>

					<motion.div
						className="flex-1 px-5 pb-5 flex flex-col justify-end relative z-20"
						drag="y"
						dragConstraints={{ top: 0, bottom: 0 }}
						dragElastic={0.2}
						onDragEnd={handleDragEnd}
						style={{ y }}
					>
						<motion.div
							style={{ opacity, scale }}
							className="flex flex-col gap-1"
						>
							{!targetEntity ? (
								<div className="flex flex-col items-start justify-end h-16 text-zinc-400">
									<span className="text-sm font-medium text-white/80">
										No calendar linked
									</span>
									<span className="text-[11px] text-zinc-500">
										Link a calendar.* entity
									</span>
								</div>
							) : error ? (
								<div className="text-xs text-rose-400 line-clamp-2">
									{error}
								</div>
							) : currentEvent ? (
								<>
									<div className="flex items-center gap-2 mb-1">
										<div
											className={cn(
												"w-1.5 h-1.5 rounded-full",
												EVENT_TONE_CLASSES[currentEvent.tone].dot,
											)}
										/>
										<span className="text-[10px] text-zinc-400 uppercase font-medium">
											{isSameDay(currentEvent.start, new Date())
												? eventIndex === 0
													? "Up Next"
													: "Later Today"
												: format(currentEvent.start, "MMM d")}
										</span>
									</div>
									<h3 className="text-lg font-medium text-white leading-snug line-clamp-2">
										{currentEvent.title}
									</h3>
									<div className="flex items-center gap-2 text-sm text-zinc-400 mt-1">
										<span>{format(currentEvent.start, "h:mm a")}</span>
										{currentEvent.location && (
											<>
												<span>•</span>
												<span className="truncate max-w-[120px]">
													{currentEvent.location}
												</span>
											</>
										)}
									</div>
								</>
							) : (
								<div className="flex flex-col items-center justify-center h-20 text-zinc-500">
									<span className="text-sm">
										{loading ? "Loading events..." : "No upcoming events"}
									</span>
								</div>
							)}
						</motion.div>

						{upcomingEvents.length > 1 && (
							<div className="absolute right-0 top-1/2 -translate-y-1/2 flex flex-col gap-1">
								{upcomingEvents.map((evt, i) => (
									<div
										key={evt.id}
										className={cn(
											"w-1 rounded-full transition-all duration-300",
											i === eventIndex ? "h-3 bg-white" : "h-1 bg-white/20",
										)}
									/>
								))}
							</div>
						)}
					</motion.div>
				</AuroraCard>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[800px] sm:rounded-[32px] p-0 overflow-hidden gap-0 max-h-[90vh] flex flex-col md:flex-row"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{calendarLabel}</DialogTitle>
						<DialogDescription>Schedule and Events</DialogDescription>
					</DialogHeader>

					<div className="w-full md:w-[320px] bg-zinc-950/60 border-b md:border-b-0 md:border-r border-white/5 flex flex-col">
						<div className="p-4 border-b border-white/5 flex items-center justify-between">
							<h3 className="text-sm font-medium text-white truncate">
								{selectedDate
									? format(selectedDate, "MMMM yyyy")
									: calendarLabel}
							</h3>
							<button
								type="button"
								aria-label="Refresh Calendar"
								onClick={() => void loadEvents(selectedDate ?? new Date())}
								className="p-2 rounded-full hover:bg-white/5 transition-colors"
							>
								<RefreshCw
									className={cn(
										"w-4 h-4 text-zinc-400",
										loading && "animate-spin",
									)}
								/>
							</button>
						</div>

						<div className="p-2 flex justify-center">
							<Calendar
								mode="single"
								selected={selectedDate}
								onSelect={(date) => {
									setSelectedDate(date);
									hapticLight();
								}}
								className="rounded-md border-0 text-white"
								classNames={{
									selected:
										"bg-indigo-600 text-white hover:bg-indigo-600 hover:text-white focus:bg-indigo-600 focus:text-white",
									today: "bg-zinc-800 text-zinc-100",
									weekday: "text-zinc-500 font-normal text-[0.8rem] w-8",
									day: "text-center text-sm p-0 relative [&:has([aria-selected])]:bg-zinc-800/50 first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
								}}
							/>
						</div>
					</div>

					<div className="flex-1 flex flex-col min-h-[400px] bg-zinc-900/30 relative">
						<div className="h-16 border-b border-white/5 flex items-center justify-between px-6 shrink-0">
							<div>
								<h2 className="text-xl font-bold text-white">
									{selectedDate && isSameDay(selectedDate, new Date())
										? "Today"
										: selectedDate
											? format(selectedDate, "EEEE, MMM d")
											: "Events"}
								</h2>
								<p className="text-xs text-zinc-400">
									{selectedEvents.length} events scheduled
								</p>
							</div>
						</div>

						<div className="flex-1 overflow-y-auto custom-scrollbar p-6 [contain:content] will-change-[scroll-position]">
							{!targetEntity ? (
								<div className="h-full flex flex-col items-center justify-center text-zinc-500 text-center space-y-2">
									<CalendarIcon className="w-8 h-8 opacity-25" />
									<p className="text-sm">No Home Assistant calendar linked.</p>
								</div>
							) : error ? (
								<div className="h-full flex flex-col items-center justify-center text-rose-400 text-sm text-center">
									{error}
								</div>
							) : selectedEvents.length > 0 ? (
								<div className="aurora-fade-panel space-y-1" data-state="open">
									{selectedEvents.map((event) => (
										<EventRow key={event.id} event={event} />
									))}
								</div>
							) : (
								<div className="h-full flex flex-col items-center justify-center text-zinc-500 space-y-4">
									<div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
										<CalendarIcon className="w-8 h-8 opacity-20" />
									</div>
									<p>{loading ? "Loading..." : "No events scheduled"}</p>
								</div>
							)}
						</div>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
