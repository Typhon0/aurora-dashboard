import { type EntityName, useEntity, useHass, useService } from "@hakit/core";
import {
	addDays,
	differenceInDays,
	format,
	isSameDay,
	startOfToday,
} from "date-fns";
import {
	AlertTriangle,
	Calendar as CalendarIcon,
	Check,
	ChevronRight,
	Leaf,
	Recycle,
	RefreshCw,
	Trash2,
} from "lucide-react";
import {
	motion,
	type PanInfo,
	useMotionValue,
	useTransform,
} from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadChecklist, toggleChecklist } from "../../lib/pickupChecklist";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { AuroraCard } from "./base/AuroraCard";

interface AuroraGarbageCollectionCardProps {
	entity?: EntityName;
	entityId?: EntityName;
	className?: string;
	titleOverride?: string;
}

type WasteType = "general" | "recycle" | "organic";

interface PickupEvent {
	id: string;
	type: WasteType;
	label: string;
	date: Date;
	completed: boolean;
}

const BIN_STYLES: Record<
	WasteType,
	{ box: string; dot: string; label: string }
> = {
	general: {
		box: "bg-slate-500/20 ring-slate-500/30 text-slate-300",
		dot: "bg-slate-400",
		label: "General Waste",
	},
	recycle: {
		box: "bg-amber-500/20 ring-amber-500/30 text-amber-400",
		dot: "bg-amber-400",
		label: "Recycling",
	},
	organic: {
		box: "bg-emerald-500/20 ring-emerald-500/30 text-emerald-400",
		dot: "bg-emerald-400",
		label: "Organic / Bio",
	},
};

function classifyWasteType(text: string): WasteType {
	const t = text.toLowerCase();
	if (
		t.includes("recycl") ||
		t.includes("jaune") ||
		t.includes("tri") ||
		t.includes("plastic") ||
		t.includes("paper") ||
		t.includes("glass") ||
		t.includes("verre")
	) {
		return "recycle";
	}
	if (
		t.includes("organic") ||
		t.includes("bio") ||
		t.includes("compost") ||
		t.includes("green") ||
		t.includes("vert") ||
		t.includes("garden")
	) {
		return "organic";
	}
	return "general";
}

function parseDateValue(raw: unknown): Date | null {
	if (!raw) return null;
	if (typeof raw === "object" && raw !== null) {
		const obj = raw as { dateTime?: string; date?: string };
		return parseDateValue(obj.dateTime ?? obj.date);
	}
	if (typeof raw === "string" || typeof raw === "number") {
		const parsed = new Date(raw);
		return Number.isNaN(parsed.getTime()) ? null : parsed;
	}
	return null;
}

const hapticLight = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(10);
};
const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};
const hapticHeavy = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(40);
};

const BinIcon = ({
	type,
	className,
}: {
	type: WasteType;
	className?: string;
}) => {
	const Icon =
		type === "recycle" ? Recycle : type === "organic" ? Leaf : Trash2;
	return (
		<div
			className={cn(
				"flex items-center justify-center rounded-xl ring-1 ring-inset shadow-lg",
				BIN_STYLES[type].box,
				className,
			)}
		>
			<Icon className="w-1/2 h-1/2" />
		</div>
	);
};

export const AuroraGarbageCollectionCard: React.FC<
	AuroraGarbageCollectionCardProps
> = ({ entity, entityId, className, titleOverride }) => {
	const targetEntity = entity ?? entityId;
	const rawEntity = useEntity(
		(targetEntity ?? "__none__.garbage") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const calendarSvc = useService("calendar");
	const callApi = useHass((s) => s.helpers.callApi);

	const [open, setOpen] = useState(false);
	const [isPressed, setIsPressed] = useState(false);
	const [loading, setLoading] = useState(false);
	const [completedIds, setCompletedIds] = useState<string[]>([]);
	const [calendarPickups, setCalendarPickups] = useState<PickupEvent[]>([]);
	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const isCalendarEntity = Boolean(targetEntity?.startsWith("calendar."));

	// Pickups already taken out stay checked across reloads.
	useEffect(() => {
		setCompletedIds(
			targetEntity ? loadChecklist(localStorage, targetEntity) : [],
		);
	}, [targetEntity]);

	const loadCalendarPickups = useCallback(async () => {
		if (!targetEntity || !isCalendarEntity) return;
		setLoading(true);
		const start = startOfToday();
		const end = addDays(start, 30);
		try {
			let rawEvents: Array<{
				uid?: string;
				id?: string | number;
				summary?: string;
				title?: string;
				start?: unknown;
			}> = [];

			const res = await calendarSvc.getEvents<
				Record<string, { events?: typeof rawEvents }>
			>({
				target: targetEntity,
				serviceData: {
					start_date_time: start.toISOString(),
					end_date_time: end.toISOString(),
				},
				returnResponse: true,
			});
			const list = res?.response?.[targetEntity]?.events;
			if (Array.isArray(list)) {
				rawEvents = list;
			} else if (callApi) {
				const rest = await callApi<typeof rawEvents>(
					`/calendars/${targetEntity}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`,
				);
				if (rest.status === "success" && Array.isArray(rest.data)) {
					rawEvents = rest.data;
				}
			}

			const parsed: PickupEvent[] = [];
			rawEvents.forEach((ev, idx) => {
				const date = parseDateValue(ev.start);
				if (!date) return;
				const label = String(ev.summary || ev.title || "Waste Pickup");
				parsed.push({
					id: String(ev.uid ?? ev.id ?? `${date.toISOString()}-${idx}`),
					type: classifyWasteType(label),
					label,
					date,
					completed: false,
				});
			});
			parsed.sort((a, b) => a.date.getTime() - b.date.getTime());
			setCalendarPickups(parsed);
		} catch {
			setCalendarPickups([]);
		} finally {
			setLoading(false);
		}
	}, [targetEntity, isCalendarEntity, calendarSvc, callApi]);

	useEffect(() => {
		void loadCalendarPickups();
	}, [loadCalendarPickups]);

	const sensorPickups = useMemo<PickupEvent[]>(() => {
		if (!targetEntity || isCalendarEntity || !rawEntity) return [];
		const attrs = rawEntity.attributes as Record<string, unknown>;
		const items: PickupEvent[] = [];

		const listSource = Array.isArray(attrs.upcoming)
			? (attrs.upcoming as Array<Record<string, unknown>>)
			: Array.isArray(attrs.events)
				? (attrs.events as Array<Record<string, unknown>>)
				: null;

		if (listSource) {
			listSource.forEach((item, idx) => {
				const date = parseDateValue(item.date ?? item.start ?? item.next_date);
				if (!date) return;
				const label = String(
					item.type ?? item.summary ?? item.friendly_name ?? "Pickup",
				);
				items.push({
					id: `${targetEntity}-${idx}`,
					type: classifyWasteType(label),
					label,
					date,
					completed: false,
				});
			});
		} else {
			const nextDate =
				parseDateValue(attrs.next_date ?? attrs.date) ??
				(typeof attrs.daysTo === "number"
					? addDays(startOfToday(), attrs.daysTo)
					: !Number.isNaN(Number(rawEntity.state)) && rawEntity.state !== ""
						? addDays(startOfToday(), Number(rawEntity.state))
						: null);

			if (nextDate) {
				const label = String(
					attrs.type ??
						attrs.friendly_name ??
						titleOverride ??
						"Waste Collection",
				);
				items.push({
					id: `${targetEntity}-next`,
					type: classifyWasteType(label),
					label,
					date: nextDate,
					completed: false,
				});
			}
		}

		return items.sort((a, b) => a.date.getTime() - b.date.getTime());
	}, [targetEntity, isCalendarEntity, rawEntity, titleOverride]);

	const schedule = useMemo(() => {
		const base = isCalendarEntity ? calendarPickups : sensorPickups;
		const completedSet = new Set(completedIds);
		return base.map((item) => ({
			...item,
			completed: completedSet.has(item.id),
		}));
	}, [isCalendarEntity, calendarPickups, sensorPickups, completedIds]);

	const x = useMotionValue(0);
	const opacity = useTransform(x, [0, 100], [1, 0]);
	const checkOpacity = useTransform(x, [0, 50, 100], [0, 1, 1]);
	const checkScale = useTransform(x, [0, 100], [0.5, 1.2]);
	const bgOpacity = useTransform(x, [0, 100], [0, 1]);

	const upcomingPickups = useMemo(
		() => schedule.filter((e) => !e.completed),
		[schedule],
	);
	const nextPickupDate = upcomingPickups[0]?.date;
	const nextBins = nextPickupDate
		? upcomingPickups.filter((e) => isSameDay(e.date, nextPickupDate))
		: [];

	const daysUntil = nextPickupDate
		? differenceInDays(nextPickupDate, startOfToday())
		: 99;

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
		if (info.offset.x > 100 && nextBins.length > 0) {
			hapticHeavy();
			const added = nextBins
				.map((bin) => bin.id)
				.filter((id) => !completedIds.includes(id));
			if (!targetEntity) {
				setCompletedIds([...completedIds, ...added]);
				return;
			}
			let next = completedIds;
			for (const id of added) {
				next = toggleChecklist(localStorage, targetEntity, id);
			}
			setCompletedIds(next);
		}
	};

	const getDayLabel = (days: number) => {
		if (days <= 0) return "Today";
		if (days === 1) return "Tomorrow";
		return `in ${days} days`;
	};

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
					<motion.div
						style={{ opacity: bgOpacity }}
						className="absolute inset-0 bg-emerald-500/20 z-0"
					/>

					<motion.div
						className="flex-1 flex flex-col relative z-10"
						drag="x"
						dragConstraints={{ left: 0, right: 0 }}
						dragElastic={0.2}
						onDragEnd={handleDragEnd}
						style={{ x }}
					>
						<motion.div
							style={{ opacity: checkOpacity, scale: checkScale }}
							className="absolute inset-0 flex items-center justify-center pointer-events-none"
						>
							<div className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/50">
								<Check className="w-8 h-8 text-white stroke-[3]" />
							</div>
						</motion.div>

						<motion.div
							style={{ opacity }}
							className="flex-1 flex flex-col p-5"
						>
							<div className="flex items-center justify-between mb-4">
								<div className="flex items-center gap-2 min-w-0">
									<Trash2 className="w-4 h-4 text-zinc-400 shrink-0" />
									<span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 truncate">
										{titleOverride ||
											rawEntity?.attributes?.friendly_name ||
											"Waste Collection"}
									</span>
								</div>
								{nextBins.length > 0 && daysUntil <= 1 && (
									<div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/20 text-[10px] text-red-400 font-bold">
										<AlertTriangle className="w-3 h-3" />
										<span>Pickup {getDayLabel(daysUntil)}</span>
									</div>
								)}
							</div>

							{!targetEntity ? (
								<div className="flex-1 flex flex-col items-center justify-center text-center text-zinc-400">
									<Trash2 className="w-7 h-7 opacity-25 mb-2" />
									<span className="text-xs font-medium text-white/80">
										No waste entity linked
									</span>
									<span className="text-[11px] text-zinc-500 mt-0.5">
										Link a calendar.* or sensor.*
									</span>
								</div>
							) : nextBins.length > 0 && nextPickupDate ? (
								<div className="flex-1 flex flex-col justify-center gap-4">
									<div className="flex items-center gap-4">
										{nextBins.map((bin) => (
											<div
												key={bin.id}
												className="flex flex-col items-center gap-2"
											>
												<BinIcon
													type={bin.type}
													className="w-14 h-14 text-2xl"
												/>
												<span className="text-[10px] font-medium text-zinc-400">
													{BIN_STYLES[bin.type].label.split(" ")[0]}
												</span>
											</div>
										))}
									</div>

									<div className="mt-2">
										<h3 className="text-3xl font-light text-white">
											{format(nextPickupDate, "EEEE")}
										</h3>
										<p className="text-sm text-zinc-400">
											{getDayLabel(daysUntil)} •{" "}
											{format(nextPickupDate, "MMM d")}
										</p>
									</div>
								</div>
							) : (
								<div className="flex-1 flex flex-col items-center justify-center text-zinc-500">
									<Check className="w-8 h-8 opacity-20 mb-2" />
									<span className="text-sm">
										{loading ? "Loading schedule..." : "No upcoming pickups"}
									</span>
								</div>
							)}
						</motion.div>

						{nextBins.length > 0 && (
							<motion.div
								style={{ opacity }}
								className="absolute bottom-4 left-0 right-0 flex justify-center pointer-events-none"
							>
								<div className="flex items-center gap-1 text-[10px] text-zinc-600 font-medium uppercase tracking-wider opacity-50">
									<ChevronRight className="w-3 h-3" />
									Swipe to Complete
								</div>
							</motion.div>
						)}
					</motion.div>
				</AuroraCard>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[500px] sm:rounded-[32px] p-0 overflow-hidden gap-0 max-h-[90vh] flex flex-col"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>Waste Schedule</DialogTitle>
						<DialogDescription>
							Upcoming pickups from Home Assistant
						</DialogDescription>
					</DialogHeader>

					<div className="p-6 border-b border-white/5 bg-zinc-900/50">
						<div className="flex items-center justify-between">
							<div>
								<h2 className="text-xl font-bold text-white">Schedule</h2>
								<p className="text-xs text-zinc-400">
									{targetEntity || "Not configured"}
								</p>
							</div>
							{isCalendarEntity ? (
								<button
									type="button"
									aria-label="Refresh Pickups"
									onClick={() => void loadCalendarPickups()}
									className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center"
								>
									<RefreshCw
										className={cn(
											"w-4 h-4 text-zinc-400",
											loading && "animate-spin",
										)}
									/>
								</button>
							) : (
								<div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
									<CalendarIcon className="w-5 h-5 text-zinc-400" />
								</div>
							)}
						</div>
					</div>

					<div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2 [contain:content] will-change-[scroll-position]">
						{schedule.length === 0 ? (
							<div className="py-12 text-center text-sm text-zinc-500">
								{!targetEntity
									? "Link a Home Assistant calendar or waste_collection_schedule sensor."
									: "No scheduled pickups found."}
							</div>
						) : (
							schedule
								.reduce<
									Array<{ dateStr: string; date: Date; events: PickupEvent[] }>
								>((acc, curr) => {
									const dateStr = format(curr.date, "yyyy-MM-dd");
									const existing = acc.find((g) => g.dateStr === dateStr);
									if (existing) {
										existing.events.push(curr);
									} else {
										acc.push({ dateStr, date: curr.date, events: [curr] });
									}
									return acc;
								}, [])
								.map((group, i) => {
									const isNext =
										i === 0 && !group.events.every((e) => e.completed);
									return (
										<div
											key={group.dateStr}
											className={cn(
												"p-4 rounded-2xl border transition-colors",
												isNext
													? "bg-white/5 border-white/10"
													: "border-transparent opacity-75",
											)}
										>
											<div className="flex items-start justify-between mb-3">
												<div>
													<h4
														className={cn(
															"font-medium",
															isNext ? "text-white" : "text-zinc-400",
														)}
													>
														{format(group.date, "EEEE, MMM d")}
													</h4>
													{isNext && (
														<span className="text-[10px] text-indigo-400 uppercase font-bold tracking-wider">
															Next Pickup
														</span>
													)}
												</div>
												{group.events.every((e) => e.completed) && (
													<div className="flex items-center gap-1 text-emerald-500 text-xs font-medium">
														<Check className="w-3 h-3" />
														Done
													</div>
												)}
											</div>

											<div className="flex flex-wrap gap-2">
												{group.events.map((e) => (
													<div
														key={e.id}
														className="flex items-center gap-2 bg-black/25 px-3 py-2 rounded-lg border border-white/5"
													>
														<div
															className={cn(
																"w-2 h-2 rounded-full",
																BIN_STYLES[e.type].dot,
															)}
														/>
														<span className="text-xs text-zinc-300">
															{e.label}
														</span>
													</div>
												))}
											</div>
										</div>
									);
								})
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
