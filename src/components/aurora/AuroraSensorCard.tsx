import {
	type EntityName,
	useEntity,
	useHistory,
	useService,
} from "@hakit/core";
import {
	Activity,
	Battery,
	Droplets,
	History,
	Settings,
	Thermometer,
	Wind,
	Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useMemo, useState } from "react";
import {
	computeHistoryStats,
	extractNumericHistoryPoints,
	useLiveSampleHistory,
} from "../../lib/historyUtils";
import { describeRoomStatus } from "../../lib/roomStatus";
import { labelFor } from "../../lib/stateLabels";
import { cn } from "../../lib/utils";
import { CanvasAreaChart } from "../charts/CanvasAreaChart";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";

// --- Types & Interfaces ---

interface AuroraSensorProps {
	entityId: EntityName;
	className?: string;
	/** Schedule that owns the reading, shown as `Planning actif` / `éco`. */
	scheduleEntityId?: EntityName;
	/** Wording for an integration state, e.g. `Aucun`. */
	unavailableLabel?: string;
	/** Entity the card drives instead of opening its history. */
	tapTargetEntityId?: EntityName;
	/** Lock the inspector can drive, for a PC/session sensor. */
	lockEntityId?: EntityName;
	/** Script the inspector can run to leave, for a PC/session sensor. */
	leaveScriptEntityId?: EntityName;
	titleOverride?: string;
}

type SensorType = "temp" | "humidity" | "power" | "battery" | "aqi" | "generic";

interface SensorTheme {
	type: SensorType;
	icon: React.ElementType;
	color: string; // Primary accent
	gradient: string; // Background gradient class
	unit: string;
	precision: number;
	min: number; // For progress rings/bars
	max: number;
}

// --- 1. Intelligence Engine (Infer Functionality) ---

const inferSensorType = (entity: any): SensorTheme => {
	const dc = entity.attributes.device_class;
	const unit = entity.attributes.unit_of_measurement?.toLowerCase() || "";
	const id = entity.entity_id;

	// Temperature
	if (dc === "temperature" || unit.includes("c") || unit.includes("f")) {
		return {
			type: "temp",
			icon: Thermometer,
			color: "#ff9f0a", // Apple Amber
			gradient: "from-orange-500/20 to-orange-500/5",
			unit: String(entity.attributes.unit_of_measurement || "°C"),
			precision: 1,
			min: 0,
			max: 40,
		};
	}

	// Humidity
	if (dc === "humidity" || unit.includes("%")) {
		return {
			type: "humidity",
			icon: Droplets,
			color: "#32ade6", // Apple Cyan
			gradient: "from-blue-500/20 to-blue-500/5",
			unit: "%",
			precision: 0,
			min: 0,
			max: 100,
		};
	}

	// Power
	if (dc === "power" || unit.includes("w") || unit.includes("kw")) {
		return {
			type: "power",
			icon: Zap,
			color: "#ffd60a", // Bright Yellow
			gradient: "from-yellow-500/20 to-yellow-500/5",
			unit: "W",
			precision: 0,
			min: 0,
			max: 3000,
		};
	}

	// Battery
	if (dc === "battery") {
		return {
			type: "battery",
			icon: Battery,
			color: "#30d158", // Apple Green
			gradient: "from-green-500/20 to-green-500/5",
			unit: "%",
			precision: 0,
			min: 0,
			max: 100,
		};
	}

	// Air Quality
	if (dc === "aqi" || dc === "carbon_dioxide" || id.includes("aqi")) {
		return {
			type: "aqi",
			icon: Wind,
			color: "#32d74b", // Green (changes to red logic handled in component)
			gradient: "from-emerald-500/20 to-emerald-500/5",
			unit: "AQI",
			precision: 0,
			min: 0,
			max: 500,
		};
	}

	// Generic Fallback
	return {
		type: "generic",
		icon: Activity,
		color: "#aeaeb2", // Grey
		gradient: "from-zinc-500/20 to-zinc-500/5",
		unit: unit,
		precision: 1,
		min: 0,
		max: 100,
	};
};

// --- 3. Micro-Interactions ---

const hapticFeedback = (type: "light" | "medium" | "heavy" | "success") => {
	if (typeof navigator === "undefined" || !navigator.vibrate) return;
	switch (type) {
		case "light":
			navigator.vibrate(10);
			break;
		case "medium":
			navigator.vibrate(20);
			break;
		case "heavy":
			navigator.vibrate(40);
			break;
		case "success":
			navigator.vibrate([10, 30, 10]);
			break;
	}
};

// --- 4. Main Component ---

export function AuroraSensorCard({
	entityId,
	className,
	scheduleEntityId,
	unavailableLabel,
	tapTargetEntityId,
	lockEntityId,
	leaveScriptEntityId,
	titleOverride,
}: AuroraSensorProps) {
	const rawEntity = useEntity(entityId, { returnNullIfNotFound: true });
	const schedule = useEntity(
		(scheduleEntityId ?? "__none__.schedule") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const target = useEntity(
		(tapTargetEntityId ?? "__none__.sensor") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const lock = useEntity((lockEntityId ?? "__none__.lock") as EntityName, {
		returnNullIfNotFound: true,
	});
	const mediaPlayer = useService("media_player");
	const lights = useService("light");
	const switches = useService("switch");
	const locks = useService("lock");
	const scripts = useService("script");
	const entity = rawEntity ?? {
		entity_id: entityId,
		state: "unavailable",
		attributes: {
			friendly_name: entityId.split(".")[1]?.replace(/_/g, " ") || "Sensor",
		},
	};
	const [isOpen, setIsOpen] = useState(false);
	const [targetOpen, setTargetOpen] = useState(false);
	const [detailView, setDetailView] = useState<"graph" | "settings">("graph");
	const [timeRange, setTimeRange] = useState<"24h" | "7d">("24h");

	// State & Config
	const config = useMemo(() => inferSensorType(entity as any), [entity]);
	const rawState = String(entity.state ?? "").trim();
	const rawValue = parseFloat(rawState);
	const isOffline =
		rawState === "" || rawState === "unavailable" || rawState === "unknown";
	const isNumeric = !isOffline && Number.isFinite(rawValue);
	const isUnavailable = isOffline || !isNumeric;
	const value = isNumeric ? rawValue : 0;

	// Dynamic Colors for AQI/Battery
	const activeColor = useMemo(() => {
		if (config.type === "aqi") return value > 100 ? "#ff453a" : config.color;
		if (config.type === "battery") return value < 20 ? "#ff453a" : config.color;
		return config.color;
	}, [config, value]);

	// Lightweight in-memory live samples on closed tile; Recorder history only while modal open.
	const liveSamples = useLiveSampleHistory(
		entityId,
		isUnavailable ? null : value,
	);
	const history = useHistory(entityId, {
		hoursToShow: timeRange === "24h" ? 24 : 168,
		disable: !isOpen,
		forceNumeric: true,
	});

	const modalHistoryData = useMemo(
		() =>
			extractNumericHistoryPoints(
				history.entityHistory,
				history.timeline,
				timeRange,
			),
		[history.entityHistory, history.timeline, timeRange],
	);

	// Stats
	const stats = useMemo(
		() => computeHistoryStats(modalHistoryData),
		[modalHistoryData],
	);

	// Formatted Value
	const displayValue = isUnavailable ? "--" : value.toFixed(config.precision);
	const scheduleStatus = describeRoomStatus(String(schedule?.state ?? ""), "");
	const offlineLabel = unavailableLabel ?? "Hors ligne";
	const targetDomain = tapTargetEntityId?.split(".")[0] ?? "";
	const targetState = String(target?.state ?? "");
	const hasActions = Boolean(
		tapTargetEntityId || lockEntityId || leaveScriptEntityId,
	);

	const runTargetAction = async () => {
		if (!tapTargetEntityId) return;
		hapticFeedback("light");
		try {
			if (targetDomain === "media_player") {
				if (targetState === "playing") {
					await mediaPlayer.mediaPause({ target: tapTargetEntityId });
				} else {
					await mediaPlayer.mediaPlay({ target: tapTargetEntityId });
				}
				return;
			}
			if (targetDomain === "light") {
				await lights.toggle({ target: tapTargetEntityId });
				return;
			}
			if (targetDomain === "switch" || targetDomain === "input_boolean") {
				await switches.toggle({ target: tapTargetEntityId });
			}
		} catch {
			// An integration that refuses a command keeps its last state.
		}
	};

	const toggleLock = async () => {
		if (!lockEntityId) return;
		hapticFeedback("medium");
		try {
			if (String(lock?.state ?? "") === "locked") {
				await locks.unlock({ target: lockEntityId });
			} else {
				await locks.lock({ target: lockEntityId });
			}
		} catch {
			// Keep the lock's own state on refusal.
		}
	};

	const runLeaveScript = async () => {
		if (!leaveScriptEntityId) return;
		hapticFeedback("success");
		try {
			await scripts.turnOn({ target: leaveScriptEntityId });
		} catch {
			// Keep the script's own state on refusal.
		}
	};

	return (
		<>
			<motion.div
				whileHover={{ scale: 1.02 }}
				whileTap={{ scale: 0.96 }}
				onClick={() => {
					hapticFeedback("light");
					if (hasActions) {
						setTargetOpen(true);
						return;
					}
					setIsOpen(true);
				}}
				onContextMenu={(e) => {
					e.preventDefault();
					hapticFeedback("medium");
					setIsOpen(true);
				}}
				className={cn(
					"relative h-full min-h-0 w-full flex flex-col justify-between p-4 select-none cursor-pointer overflow-hidden",
					"rounded-[24px]", // Super-ellipse
					"bg-zinc-900/40", // Tinted glass, no blur pass
					"border border-white/5 ring-1 ring-white/10 ring-inset", // Neo-Borders
					"group transition-all duration-500",
					className,
				)}
			>
				{/* Inner Glow (Active State) */}
				<div
					className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${activeColor}15 0%, transparent 70%)`,
					}}
				/>

				{/* Live Sample Sparkline (in-memory only, zero background Recorder query) */}
				{liveSamples.length >= 2 && (
					<div
						className="absolute inset-x-0 bottom-0 h-[60%] opacity-15 pointer-events-none grayscale group-hover:grayscale-0 transition-all duration-700"
						style={{
							maskImage: "linear-gradient(to top, black 0%, transparent 100%)",
							WebkitMaskImage:
								"linear-gradient(to top, black 0%, transparent 100%)",
						}}
					>
						<CanvasAreaChart
							data={liveSamples}
							color={activeColor}
							strokeWidth={2}
							areaOpacity={0.6}
						/>
					</div>
				)}

				{/* Header: Minimal Icon + Name */}
				<div className="relative z-10 flex justify-between items-start gap-2">
					<div className="flex min-w-0 flex-1 items-start gap-2">
						<config.icon
							className="w-5 h-5 shrink-0 mt-0.5 transition-colors duration-300"
							style={{ color: activeColor }}
							strokeWidth={2}
						/>
						<span className="text-xs font-medium leading-tight text-zinc-400 group-hover:text-zinc-200 transition-colors min-w-0 line-clamp-2">
							{titleOverride ??
								entity.attributes.friendly_name?.replace(" Sensor", "") ??
								"Sensor"}
						</span>
					</div>

					{/* Tiny Status Indicator (Only if active/warning) */}
					{!isOffline && (
						<div
							className={cn(
								"w-1.5 h-1.5 shrink-0 mt-1.5 rounded-full transition-colors",
								"bg-white/10 group-hover:bg-white/30",
							)}
						/>
					)}
				</div>

				{/* Main Value - Minimal Typography */}
				<div className="relative z-10 mt-auto min-h-0 overflow-hidden pl-0.5">
					<div className="flex items-baseline gap-1 group-hover:-translate-y-1 transition-transform duration-500 ease-out">
						{isOffline ? (
							/* An integration state is not a measurement: no numeric face. */
							<span className="text-xl font-light tracking-tight text-zinc-500">
								{offlineLabel}
							</span>
						) : !isNumeric ? (
							<span className="text-xl font-light tracking-tight text-white/90 truncate">
								{rawState}
							</span>
						) : (
							<>
								<span className="text-3xl font-light tracking-tight text-white/90">
									{displayValue}
								</span>
								<span className="text-base font-medium text-zinc-400 mb-1">
									{config.unit}
								</span>
							</>
						)}
					</div>
					{scheduleStatus ? (
						<div className="truncate text-[10px] font-medium uppercase tracking-wider text-zinc-500">
							{scheduleStatus}
						</div>
					) : null}
				</div>
			</motion.div>

			{/* --- INSPECTOR MODAL (Keep Existing Logic) --- */}
			<Dialog open={isOpen} onOpenChange={setIsOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="max-w-[420px] p-0 bg-[#161618]/95 border border-white/10 rounded-[40px] shadow-2xl overflow-hidden"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>
							{entity.attributes.friendly_name || "Sensor Details"}
						</DialogTitle>
						<DialogDescription>
							Detailed historical data and configuration for this sensor.
						</DialogDescription>
					</DialogHeader>
					<motion.div
						initial={{ opacity: 0, scale: 0.95 }}
						animate={{ opacity: 1, scale: 1 }}
						className="relative flex flex-col h-full text-zinc-100"
					>
						{/* Modal Header */}
						<div className="pt-8 px-8 pb-4 flex items-center justify-between z-20">
							<div className="flex flex-col">
								<h2 className="text-3xl font-bold tracking-tight flex items-center gap-2">
									{displayValue}
									<span className="text-xl text-zinc-500 font-medium">
										{config.unit}
									</span>
								</h2>
								<span className="text-zinc-400 font-medium">
									{entity.attributes.friendly_name}
								</span>
							</div>
							<button
								onClick={() => {
									hapticFeedback("light");
									setDetailView((v) => (v === "graph" ? "settings" : "graph"));
								}}
								className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors"
							>
								{detailView === "graph" ? (
									<Settings className="w-5 h-5" />
								) : (
									<History className="w-5 h-5" />
								)}
							</button>
						</div>

						{/* Content Switcher */}
						<AnimatePresence mode="wait">
							{detailView === "graph" ? (
								<motion.div
									key="graph"
									initial={{ opacity: 0, y: 20 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: -20 }}
									className="flex-1 flex flex-col"
								>
									{/* Main Chart */}
									<div className="h-[240px] w-full mt-2 relative group">
										{history.error ? (
											<div
												role="alert"
												className="h-full flex items-center justify-center px-8 text-center text-xs text-rose-400"
											>
												History unavailable: {history.error.message}
											</div>
										) : history.loading ? (
											<div className="h-full flex items-center justify-center text-xs text-zinc-500">
												Loading Recorder history...
											</div>
										) : modalHistoryData.length === 0 ? (
											<div className="h-full flex items-center justify-center text-xs text-zinc-500">
												No recorded numeric values in the last {timeRange}.
											</div>
										) : (
											<CanvasAreaChart
												data={modalHistoryData}
												color={activeColor}
												strokeWidth={3}
												showGrid
												showTooltip
												areaOpacity={0.4}
											/>
										)}

										{/* Time Range Selector (Overlay) */}
										<div className="absolute top-4 right-8 flex bg-zinc-900/90 rounded-lg p-1 border border-white/10">
											{(["24h", "7d"] as const).map((t) => (
												<button
													key={t}
													type="button"
													onClick={() => {
														hapticFeedback("light");
														setTimeRange(t);
													}}
													className={cn(
														"px-3 py-1 text-xs font-bold rounded-md transition-all",
														timeRange === t
															? "bg-white/20 text-white"
															: "text-zinc-500 hover:text-zinc-300",
													)}
												>
													{t}
												</button>
											))}
										</div>
									</div>

									{/* Stats Grid */}
									<div className="grid grid-cols-3 gap-4 p-8 pt-4">
										<div className="bg-white/5 rounded-2xl p-4 border border-white/5 flex flex-col items-center">
											<span className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">
												Min
											</span>
											<span className="text-xl font-light">
												{stats ? stats.min.toFixed(1) : "--"}
											</span>
										</div>
										<div className="bg-white/5 rounded-2xl p-4 border border-white/5 flex flex-col items-center">
											<span className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">
												Avg
											</span>
											<span className="text-xl font-light text-white">
												{stats ? stats.avg.toFixed(1) : "--"}
											</span>
										</div>
										<div className="bg-white/5 rounded-2xl p-4 border border-white/5 flex flex-col items-center">
											<span className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">
												Max
											</span>
											<span className="text-xl font-light">
												{stats ? stats.max.toFixed(1) : "--"}
											</span>
										</div>
									</div>
								</motion.div>
							) : (
								<motion.div
									key="settings"
									initial={{ opacity: 0, x: 20 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: 20 }}
									className="flex-1 p-8 pt-0 overflow-y-auto"
								>
									<h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">
										Configuration
									</h3>
									<div className="space-y-4">
										<div className="space-y-2">
											<label className="text-sm font-medium text-zinc-300">
												Custom Name
											</label>
											<input
												type="text"
												placeholder={entity.attributes.friendly_name}
												className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-white/20"
											/>
										</div>

										<div className="space-y-2">
											<label className="text-sm font-medium text-zinc-300">
												Icon
											</label>
											<div className="flex gap-3 overflow-x-auto pb-2">
												{[
													Thermometer,
													Droplets,
													Zap,
													Wind,
													Activity,
													Battery,
												].map((Icon, i) => (
													<button
														key={Icon.displayName ?? `icon-${i}`}
														className="w-12 h-12 flex-shrink-0 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors"
													>
														<Icon className="w-5 h-5 text-zinc-400" />
													</button>
												))}
											</div>
										</div>

										<div className="pt-4 border-t border-white/5">
											<h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">
												Alert Thresholds
											</h3>
											<div className="bg-white/5 rounded-2xl p-4 space-y-6">
												<div className="space-y-2">
													<div className="flex justify-between text-sm">
														<span className="text-zinc-400">Low Warning</span>
														<span className="font-mono text-blue-400">
															{config.min} {config.unit}
														</span>
													</div>
													<input
														type="range"
														className="w-full accent-blue-500 bg-white/10 h-1 rounded-full appearance-none"
													/>
												</div>
												<div className="space-y-2">
													<div className="flex justify-between text-sm">
														<span className="text-zinc-400">High Warning</span>
														<span className="font-mono text-red-400">
															{config.max} {config.unit}
														</span>
													</div>
													<input
														type="range"
														className="w-full accent-red-500 bg-white/10 h-1 rounded-full appearance-none"
													/>
												</div>
											</div>
										</div>
									</div>
								</motion.div>
							)}
						</AnimatePresence>
					</motion.div>
				</DialogContent>
			</Dialog>

			<Dialog open={targetOpen} onOpenChange={setTargetOpen}>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="gap-0 overflow-hidden rounded-[36px] border border-white/10 bg-[#161618]/95 p-0 text-zinc-100 sm:max-w-[380px]"
				>
					<DialogHeader className="px-6 pt-8 pb-4 text-center">
						<DialogTitle className="text-lg font-semibold tracking-tight">
							{titleOverride ?? entity.attributes.friendly_name ?? "Commande"}
						</DialogTitle>
						<DialogDescription className="text-xs text-zinc-500">
							{target
								? `${String(target.attributes.friendly_name ?? tapTargetEntityId)} • ${labelFor(
										{
											entity_id: tapTargetEntityId ?? "",
											state: String(target.state ?? ""),
											attributes: target.attributes as Record<string, unknown>,
										},
									)}`
								: "Cible indisponible"}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-3 px-6 pb-8">
						{tapTargetEntityId && (
							<button
								type="button"
								onClick={() => void runTargetAction()}
								className="w-full rounded-2xl border border-white/10 bg-white/5 py-4 text-sm font-semibold text-white transition-all active:scale-95 hover:bg-white/10"
							>
								{targetDomain === "media_player"
									? targetState === "playing"
										? "Pause"
										: "Lecture"
									: "Basculer"}
							</button>
						)}

						{lockEntityId && (
							<button
								type="button"
								onClick={() => void toggleLock()}
								className="w-full rounded-2xl border border-white/10 bg-white/5 py-4 text-sm font-semibold text-white transition-all active:scale-95 hover:bg-white/10"
							>
								{String(lock?.state ?? "") === "locked"
									? "Déverrouiller"
									: "Verrouiller"}
							</button>
						)}

						{leaveScriptEntityId && (
							<button
								type="button"
								onClick={() => void runLeaveScript()}
								className="w-full rounded-2xl border border-rose-500/30 bg-rose-500/15 py-4 text-sm font-semibold text-rose-200 transition-all active:scale-95 hover:bg-rose-500/25"
							>
								Quitter
							</button>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}

export { AuroraSensorCard as AuroraSensor };
