import {
	type EntityName,
	type FilterByDomain,
	useEntity,
	useHistory,
	useService,
} from "@hakit/core";
import {
	AlertTriangle,
	Battery,
	BatteryCharging,
	CircleDot,
	Clock,
	Fan,
	History,
	Home,
	Info,
	Navigation,
	Pause,
	Play,
	Settings,
	Volume2,
	Wind,
} from "lucide-react";
import { motion } from "motion/react";
import type React from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ReactECharts } from "@/components/charts/ECharts";
import { extractNumericHistoryPoints } from "../../lib/historyUtils";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { AuroraCard } from "./base/AuroraCard";
import { AuroraErrorBoundary } from "./base/AuroraErrorBoundary";
import { EntityLogbookList } from "./base/EntityLogbookList";

interface AuroraVacuumCardProps {
	entityId: EntityName;
	className?: string;
	titleOverride?: string;
}

const hapticLight = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(10);
};
const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};
const hapticLocate = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([50, 50, 50]);
};

const stateConfig = {
	cleaning: {
		label: "En nettoyage",
		iconBg: "bg-cyan-500/20 ring-cyan-500/30",
		iconText: "text-cyan-400",
		icon: CircleDot,
		glow: "#06B6D4",
	},
	docked: {
		label: "Sur base",
		iconBg: "bg-emerald-500/20 ring-emerald-500/30",
		iconText: "text-emerald-400",
		icon: BatteryCharging,
		glow: "#10B981",
	},
	returning: {
		label: "Retour base",
		iconBg: "bg-amber-500/20 ring-amber-500/30",
		iconText: "text-amber-400",
		icon: Home,
		glow: "#F59E0B",
	},
	paused: {
		label: "En pause",
		iconBg: "bg-amber-500/20 ring-amber-500/30",
		iconText: "text-amber-400",
		icon: Pause,
		glow: "#F59E0B",
	},
	idle: {
		label: "Inactif",
		iconBg: "bg-white/5 ring-white/10",
		iconText: "text-zinc-400",
		icon: CircleDot,
		glow: "#71717A",
	},
	error: {
		label: "Erreur",
		iconBg: "bg-red-500/20 ring-red-500/30",
		iconText: "text-red-400",
		icon: AlertTriangle,
		glow: "#EF4444",
	},
};

export const AuroraVacuumCard: React.FC<AuroraVacuumCardProps> = ({
	entityId,
	className,
	titleOverride,
}) => {
	const rawEntity = useEntity(entityId, { returnNullIfNotFound: true });
	const entity = rawEntity ?? {
		state: "docked",
		last_updated: new Date().toISOString(),
		attributes: {
			friendly_name: titleOverride || "Vacuum",
			battery_level: 100,
			fan_speed: "standard",
			fan_speed_list: ["silent", "standard", "medium", "turbo"],
		},
	};
	const vacuum = useService("vacuum");

	const [open, setOpen] = useState(false);
	const [activeTab, setActiveTab] = useState<"controls" | "history" | "info">(
		"controls",
	);
	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const [isPressed, setIsPressed] = useState(false);

	const state = (entity.state as string) || "idle";
	const attrs = entity.attributes as Record<string, unknown>;
	const battery =
		typeof attrs.battery_level === "number" ? attrs.battery_level : undefined;
	const fanSpeed = String(attrs.fan_speed ?? "standard");
	const fanSpeedList = Array.isArray(attrs.fan_speed_list)
		? (attrs.fan_speed_list as string[])
		: ["silent", "standard", "medium", "turbo"];

	const cleanedArea =
		typeof attrs.cleaned_area === "number"
			? attrs.cleaned_area
			: typeof attrs.cleaning_area === "number"
				? attrs.cleaning_area
				: undefined;
	const cleaningTime =
		typeof attrs.cleaning_time === "number"
			? attrs.cleaning_time
			: typeof attrs.last_clean_duration === "number"
				? attrs.last_clean_duration
				: undefined;
	const exposedRooms = useMemo<string[]>(() => {
		if (Array.isArray(attrs.rooms)) return attrs.rooms.map(String);
		if (Array.isArray(attrs.segments)) return attrs.segments.map(String);
		return [];
	}, [attrs.rooms, attrs.segments]);

	const config =
		stateConfig[state as keyof typeof stateConfig] || stateConfig.idle;
	const isActive = state === "cleaning";
	const canStart = state === "idle" || state === "paused" || state === "docked";
	const canPause = state === "cleaning";
	const friendly =
		titleOverride ||
		(attrs.friendly_name as string | undefined) ||
		"Aspirateur";

	// Lazy Recorder history for the vacuum state timeline while modal is open
	const history = useHistory(entityId as FilterByDomain<EntityName, "vacuum">, {
		hoursToShow: 168,
		disable: !open || activeTab !== "history",
	});

	const batteryChartOption = useMemo(() => {
		const pts = extractNumericHistoryPoints(
			history.entityHistory.map((h) => ({
				s: String(
					(h.a as { battery_level?: unknown } | undefined)?.battery_level ?? "",
				),
				lc: h.lc,
				lu: h.lu,
			})),
			undefined,
			"7d",
		);
		if (pts.length === 0) return null;
		return {
			animation: false,
			grid: { top: 16, right: 12, bottom: 24, left: 32 },
			tooltip: {
				trigger: "axis",
				backgroundColor: "rgba(24,24,27,0.95)",
				borderColor: "rgba(255,255,255,0.1)",
				textStyle: { color: "#fff" },
			},
			xAxis: {
				type: "category",
				data: pts.map((p) => p.time ?? ""),
				axisLabel: { color: "#71717A", fontSize: 10 },
			},
			yAxis: {
				type: "value",
				min: 0,
				max: 100,
				axisLabel: { color: "#71717A", formatter: "{value}%" },
				splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } },
			},
			series: [
				{
					type: "line",
					smooth: true,
					showSymbol: false,
					data: pts.map((p) => p.value),
					lineStyle: { color: "#06B6D4", width: 2 },
				},
			],
		};
	}, [history.entityHistory]);

	const handleTouchStart = useCallback(() => {
		setIsPressed(true);
		hapticLight();
		longPressTimer.current = setTimeout(() => {
			hapticSuccess();
			setOpen(true);
			setIsPressed(false);
		}, 500);
	}, []);

	const handleTouchEnd = useCallback(() => {
		setIsPressed(false);
		if (longPressTimer.current) {
			clearTimeout(longPressTimer.current);
			longPressTimer.current = null;
		}
	}, []);

	const runVacuumAction = useCallback(
		async (loadingMsg: string, successMsg: string, fn: () => Promise<void>) => {
			try {
				toast.loading(loadingMsg, { id: entityId });
				await fn();
				toast.success(successMsg, { id: entityId });
				hapticSuccess();
			} catch (e: unknown) {
				toast.error(e instanceof Error ? e.message : "Échec", { id: entityId });
			}
		},
		[entityId],
	);

	const handleStart = () =>
		runVacuumAction("Démarrage du nettoyage…", "Nettoyage en cours", () =>
			vacuum.start({ target: entityId }),
		);

	const handlePause = () =>
		runVacuumAction("Mise en pause…", "En pause", () =>
			vacuum.pause({ target: entityId }),
		);

	const handleReturnToDock = () =>
		runVacuumAction("Retour à la base…", "Retour en cours", () =>
			vacuum.returnToBase({ target: entityId }),
		);

	const handleLocate = () =>
		runVacuumAction("Localisation…", "Signal sonore envoyé", async () => {
			await vacuum.locate({ target: entityId });
			hapticLocate();
		});

	const handleCleanSpot = () =>
		runVacuumAction("Nettoyage localisé…", "Nettoyage de zone lancé", () =>
			vacuum.cleanSpot({ target: entityId }),
		);

	const handleSetFanSpeed = (speed: string) =>
		runVacuumAction(`Puissance: ${speed}`, `Puissance: ${speed}`, () =>
			vacuum.setFanSpeed({
				target: entityId,
				serviceData: { fan_speed: speed },
			}),
		);

	const pct = battery ?? 0;
	const batteryColor =
		pct > 50 ? "text-green-400" : pct > 20 ? "text-amber-400" : "text-red-400";
	const strokeColor = pct > 50 ? "#10B981" : pct > 20 ? "#F59E0B" : "#EF4444";

	return (
		<>
			<motion.div
				initial={{ opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
				className="relative w-full h-full @container"
			>
				<AuroraCard
					onTouchStart={handleTouchStart}
					onTouchMove={handleTouchEnd}
					onTouchEnd={handleTouchEnd}
					onClick={() => {
						hapticLight();
						setOpen(true);
					}}
					className={cn(
						"relative flex flex-col justify-between p-4 select-none cursor-pointer group overflow-hidden h-full min-h-0",
						"rounded-[24px]",
						// `Card` ships `backdrop-blur-[40px]`; the wall owns its blur budget.
						"bg-zinc-900/40 backdrop-blur-none",
						"ring-1 ring-white/10 ring-inset",
						"border border-white/5",
						"shadow-xl shadow-black/20",
						isPressed
							? "scale-[1.02]"
							: "hover:bg-zinc-900/50 active:scale-[0.98]",
						"transition-all duration-300",
						className,
					)}
				>
					{isActive && (
						<div
							className="absolute inset-0 pointer-events-none"
							style={{
								background: `radial-gradient(circle at 50% 120%, ${config.glow}20, transparent 60%)`,
							}}
						/>
					)}

					<div className="flex justify-between items-start relative z-10">
						<div
							className={cn(
								"w-11 h-11 rounded-[14px] flex items-center justify-center relative ring-1 ring-inset",
								config.iconBg,
							)}
						>
							<config.icon
								className={cn(
									"w-5 h-5 relative z-10",
									config.iconText,
									isActive && "animate-spin",
								)}
							/>
						</div>

						<div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-white/5 ring-1 ring-white/10 ring-inset border border-white/5">
							{state === "docked" ? (
								<BatteryCharging className="w-3.5 h-3.5 text-green-400" />
							) : (
								<Battery className={cn("w-3.5 h-3.5", batteryColor)} />
							)}
							<span
								className={cn(
									"text-xs font-semibold tabular-nums",
									batteryColor,
								)}
							>
								{battery !== undefined ? `${battery}%` : "--"}
							</span>
						</div>
					</div>

					<div className="flex-1 flex flex-col items-center justify-center relative z-10 my-2 min-h-0">
						<div className="relative h-full max-h-[140px] aspect-square min-h-[76px]">
							<svg className="w-full h-full -rotate-90" viewBox="0 0 80 80">
								<circle
									cx="40"
									cy="40"
									r="36"
									fill="none"
									stroke="rgba(255,255,255,0.06)"
									strokeWidth="4"
								/>
								<circle
									cx="40"
									cy="40"
									r="36"
									fill="none"
									stroke={strokeColor}
									strokeWidth="4"
									strokeLinecap="round"
									strokeDasharray={`${(pct / 100) * 226} 226`}
								/>
							</svg>
							<div className="absolute inset-0 flex items-center justify-center">
								<CircleDot
									className={cn(
										"w-8 h-8",
										isActive ? "text-cyan-400 animate-spin" : "text-zinc-500",
									)}
								/>
							</div>
						</div>
					</div>

					<div className="flex flex-col gap-2 relative z-10 min-h-0 overflow-hidden">
						<span className="text-xs tracking-wider uppercase text-zinc-500 font-medium truncate">
							{friendly}
						</span>

						<div className="flex items-center justify-between">
							<span
								className="text-sm font-semibold"
								style={{ color: config.glow }}
							>
								{config.label}
							</span>
							{typeof cleanedArea === "number" && (
								<span className="text-xs text-zinc-400">{cleanedArea} m²</span>
							)}
						</div>

						<div className="hidden @[280px]:grid grid-cols-2 gap-2 mt-1">
							{canStart && (
								<button
									type="button"
									onClick={(e) => {
										e.stopPropagation();
										void handleStart();
									}}
									className="flex items-center justify-center gap-2 py-2 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 transition-all ring-1 ring-white/10 text-xs font-medium text-white"
								>
									<Play className="w-3.5 h-3.5" />
									<span>Démarrer</span>
								</button>
							)}
							{canPause && (
								<button
									type="button"
									onClick={(e) => {
										e.stopPropagation();
										void handlePause();
									}}
									className="flex items-center justify-center gap-2 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 active:scale-95 transition-all ring-1 ring-amber-500/20 text-xs font-medium text-amber-400"
								>
									<Pause className="w-3.5 h-3.5" />
									<span>Pause</span>
								</button>
							)}
							<button
								type="button"
								onClick={(e) => {
									e.stopPropagation();
									void handleReturnToDock();
								}}
								className="flex items-center justify-center gap-2 py-2 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 transition-all ring-1 ring-white/10 text-xs font-medium text-white"
							>
								<Home className="w-3.5 h-3.5" />
								<span>Base</span>
							</button>
						</div>
					</div>
				</AuroraCard>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[540px] sm:rounded-[28px] p-0 overflow-hidden gap-0 max-h-[90vh] flex flex-col"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{friendly}</DialogTitle>
						<DialogDescription>
							Vacuum robot control and activity
						</DialogDescription>
					</DialogHeader>

					<div className="flex flex-col items-center justify-center pt-7 pb-5 border-b border-white/5">
						<h2 className="text-xl font-semibold text-white">{friendly}</h2>
						<span className="text-sm mt-1" style={{ color: config.glow }}>
							{config.label}
						</span>
						<div className="flex items-center gap-2 mt-3 px-4 py-1.5 rounded-[12px] bg-white/5 ring-1 ring-white/10">
							{state === "docked" ? (
								<BatteryCharging className={cn("w-4 h-4", batteryColor)} />
							) : (
								<Battery className={cn("w-4 h-4", batteryColor)} />
							)}
							<span
								className={cn(
									"text-sm font-semibold tabular-nums",
									batteryColor,
								)}
							>
								{battery !== undefined ? `${battery}%` : "--"}
							</span>
						</div>
					</div>

					<div className="flex p-1 mx-6 my-4 bg-zinc-800/50 rounded-xl border border-white/5">
						{(
							[
								{ id: "controls", label: "Contrôles", icon: Fan },
								{ id: "history", label: "Historique", icon: History },
								{ id: "info", label: "Infos", icon: Settings },
							] as const
						).map((t) => (
							<button
								key={t.id}
								type="button"
								onClick={() => setActiveTab(t.id)}
								className={cn(
									"flex-1 py-2 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5",
									activeTab === t.id
										? "bg-zinc-700 text-white"
										: "text-zinc-400 hover:text-zinc-200",
								)}
							>
								<t.icon className="w-3.5 h-3.5" />
								{t.label}
							</button>
						))}
					</div>

					<div className="px-6 pb-6 flex-1 overflow-y-auto [contain:content] will-change-[scroll-position]">
						{activeTab === "controls" && (
							<div className="aurora-fade-panel space-y-4" data-state="open">
								<div className="grid grid-cols-4 gap-3">
									<button
										type="button"
										onClick={() =>
											canPause ? void handlePause() : void handleStart()
										}
										disabled={state === "returning" || state === "error"}
										className="flex flex-col items-center gap-2 p-4 rounded-[16px] bg-cyan-500/20 ring-1 ring-cyan-500/30 hover:bg-cyan-500/30 disabled:opacity-40 transition-colors"
									>
										{canPause ? (
											<Pause className="w-5 h-5 text-cyan-400" />
										) : (
											<Play className="w-5 h-5 text-cyan-400" />
										)}
										<span className="text-[10px] font-medium text-white uppercase">
											{canPause ? "Pause" : "Start"}
										</span>
									</button>

									<button
										type="button"
										onClick={() => void handleReturnToDock()}
										disabled={state === "docked" || state === "returning"}
										className="flex flex-col items-center gap-2 p-4 rounded-[16px] bg-white/5 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-40 transition-colors"
									>
										<Home className="w-5 h-5 text-green-400" />
										<span className="text-[10px] font-medium text-white uppercase">
											Base
										</span>
									</button>

									<button
										type="button"
										onClick={() => void handleLocate()}
										className="flex flex-col items-center gap-2 p-4 rounded-[16px] bg-white/5 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
									>
										<Volume2 className="w-5 h-5 text-amber-400" />
										<span className="text-[10px] font-medium text-white uppercase">
											Locate
										</span>
									</button>

									<button
										type="button"
										onClick={() => void handleCleanSpot()}
										className="flex flex-col items-center gap-2 p-4 rounded-[16px] bg-white/5 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
									>
										<Navigation className="w-5 h-5 text-indigo-400" />
										<span className="text-[10px] font-medium text-white uppercase">
											Spot
										</span>
									</button>
								</div>

								<div className="bg-white/5 rounded-[20px] p-5 border border-white/5">
									<div className="flex items-center gap-2 mb-4">
										<Wind className="w-4 h-4 text-zinc-400" />
										<span className="text-sm font-medium text-white">
											Puissance d'aspiration
										</span>
									</div>
									<div className="grid grid-cols-4 gap-2">
										{fanSpeedList.map((speed) => (
											<button
												key={speed}
												type="button"
												onClick={() => void handleSetFanSpeed(speed)}
												className={cn(
													"p-3 rounded-[12px] ring-1 ring-inset text-xs font-medium capitalize transition-colors",
													fanSpeed === speed
														? "bg-cyan-500/20 ring-cyan-500/35 text-cyan-300"
														: "bg-white/5 ring-white/10 text-zinc-400 hover:bg-white/10",
												)}
											>
												{speed}
											</button>
										))}
									</div>
								</div>

								{exposedRooms.length > 0 && (
									<div className="bg-white/5 rounded-[20px] p-4 border border-white/5 space-y-2">
										<span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
											Pièces exposées ({exposedRooms.length})
										</span>
										<div className="flex flex-wrap gap-2">
											{exposedRooms.map((room) => (
												<span
													key={room}
													className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-zinc-200"
												>
													{room}
												</span>
											))}
										</div>
									</div>
								)}
							</div>
						)}

						{activeTab === "history" && open && (
							<div className="aurora-fade-panel space-y-4" data-state="open">
								{batteryChartOption && (
									<div className="p-4 rounded-2xl bg-white/5 border border-white/5 h-[180px]">
										<ReactECharts
											option={batteryChartOption}
											style={{ height: "100%", width: "100%" }}
											opts={{ renderer: "canvas" }}
										/>
									</div>
								)}

								<AuroraErrorBoundary label="Vacuum History">
									<EntityLogbookList
										entityId={entityId}
										hoursToShow={168}
										maxItems={25}
										className="max-h-[260px]"
									/>
								</AuroraErrorBoundary>
							</div>
						)}

						{activeTab === "info" && (
							<div className="aurora-fade-panel space-y-3" data-state="open">
								{[
									{ label: "Entity ID", value: entityId, icon: Info },
									{ label: "État", value: config.label, icon: CircleDot },
									{ label: "Puissance", value: fanSpeed, icon: Wind },
									{
										label: "Surface nettoyée",
										value:
											typeof cleanedArea === "number"
												? `${cleanedArea} m²`
												: "N/A",
										icon: Navigation,
									},
									{
										label: "Durée nettoyage",
										value:
											typeof cleaningTime === "number"
												? `${cleaningTime} min`
												: "N/A",
										icon: Clock,
									},
								].map((item) => (
									<div
										key={item.label}
										className="flex items-center justify-between p-4 bg-white/5 rounded-[16px] border border-white/5"
									>
										<div className="flex items-center gap-3">
											<item.icon className="w-4 h-4 text-zinc-400" />
											<span className="text-sm text-zinc-300">
												{item.label}
											</span>
										</div>
										<span className="text-sm font-medium text-white truncate max-w-[180px]">
											{item.value}
										</span>
									</div>
								))}
							</div>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
