import { type EntityName, useEntity, useHistory } from "@hakit/core";
import {
	Activity,
	AlertCircle,
	Battery,
	CheckCircle2,
	DoorClosed,
	DoorOpen,
	Droplets,
	Eye,
	Flame,
	History,
	Home,
	Lock,
	LockOpen,
	Settings,
	ShieldAlert,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import {
	extractBinaryHistoryPoints,
	useLiveSampleHistory,
} from "../../lib/historyUtils";
import { cn } from "../../lib/utils";
import { CanvasAreaChart } from "../charts/CanvasAreaChart";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Switch } from "../ui/switch";
import { AuroraErrorBoundary } from "./base/AuroraErrorBoundary";
import { EntityLogbookList } from "./base/EntityLogbookList";

interface AuroraBinarySensorCardProps {
	entityId: EntityName;
	className?: string;
	titleOverride?: string;
	activeStates?: string[];
}

type SensorType = {
	type: string;
	icon: any;
	activeIcon: any;
	color: string;
	hex: string;
	gradient: string;
	label: string;
	activeLabel: string;
};

// --- Haptic Helpers ---
const haptic = {
	light: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	medium: () => typeof navigator !== "undefined" && navigator.vibrate?.(20),
};

// --- Sensor Logic ---
const detectSensorType = (deviceClass?: string): SensorType => {
	const dc = deviceClass?.toLowerCase() || "";

	if (dc.includes("door") || dc.includes("garage")) {
		return {
			type: "door",
			icon: DoorClosed,
			activeIcon: DoorOpen,
			color: "text-cyan-400",
			hex: "#22d3ee",
			gradient: "from-cyan-500/20 to-transparent",
			label: "Fermé",
			activeLabel: "Ouvert",
		};
	}
	if (dc.includes("window")) {
		return {
			type: "window",
			icon: Home,
			activeIcon: Home,
			color: "text-blue-400",
			hex: "#60a5fa",
			gradient: "from-blue-500/20 to-transparent",
			label: "Fermé",
			activeLabel: "Ouvert",
		};
	}
	if (
		dc.includes("motion") ||
		dc.includes("occupancy") ||
		dc.includes("presence")
	) {
		return {
			type: "motion",
			icon: Eye,
			activeIcon: Activity,
			color: "text-amber-400",
			hex: "#fbbf24",
			gradient: "from-amber-500/20 to-transparent",
			label: "Rien",
			activeLabel: "Mouvement",
		};
	}
	if (dc.includes("smoke") || dc.includes("gas") || dc.includes("heat")) {
		return {
			type: "danger",
			icon: ShieldAlert,
			activeIcon: Flame,
			color: "text-red-500",
			hex: "#ef4444",
			gradient: "from-red-500/20 to-transparent",
			label: "Sûr",
			activeLabel: "DANGER",
		};
	}
	if (dc.includes("moisture") || dc.includes("water")) {
		return {
			type: "water",
			icon: Droplets,
			activeIcon: Droplets,
			color: "text-blue-500",
			hex: "#3b82f6",
			gradient: "from-blue-500/20 to-transparent",
			label: "Sec",
			activeLabel: "Fuite",
		};
	}
	if (dc.includes("lock")) {
		return {
			type: "lock",
			icon: Lock,
			activeIcon: LockOpen,
			color: "text-emerald-400",
			hex: "#34d399",
			gradient: "from-emerald-500/20 to-transparent",
			label: "Verrouillé",
			activeLabel: "Déverrouillé",
		};
	}

	// Default
	return {
		type: "generic",
		icon: CheckCircle2,
		activeIcon: AlertCircle,
		color: "text-zinc-400",
		hex: "#a1a1aa",
		gradient: "from-zinc-500/20 to-transparent",
		label: "Normal",
		activeLabel: "Actif",
	};
};

// --- Main Component ---
export const AuroraBinarySensorCard: React.FC<AuroraBinarySensorCardProps> = ({
	entityId,
	className,
	titleOverride,
	activeStates = ["on", "open", "unlocked", "detected", "unsafe"],
}) => {
	// 1. Data Hooks
	const rawEntity = useEntity(entityId, { returnNullIfNotFound: true });
	const entity = rawEntity ?? {
		state: "off",
		attributes: {
			friendly_name: titleOverride || "Binary Sensor",
			device_class: "motion",
		},
		last_changed: new Date().toISOString(),
	};

	// 2. State & Config
	const [isOpen, setIsOpen] = useState(false);
	const [showSettings, setShowSettings] = useState(false);

	// Determine if active based on state or provided activeStates
	const isActive = activeStates.includes(entity.state);

	const fallbackChangedAt = useMemo(() => Date.now(), []);
	const lastChangedMs = new Date(
		entity.last_changed || fallbackChangedAt,
	).getTime();
	const friendlyName =
		titleOverride || entity.attributes.friendly_name || entityId;
	const config = detectSensorType(entity.attributes.device_class);

	// 3. Derived Visuals
	const liveSamples = useLiveSampleHistory(entityId, isActive ? 1 : 0, 12);
	const history = useHistory(entityId, {
		hoursToShow: 24,
		disable: !isOpen,
		significantChangesOnly: false,
	});
	const modalHistoryData = useMemo(
		() =>
			extractBinaryHistoryPoints(
				history.entityHistory,
				history.timeline,
				activeStates,
			),
		[history.entityHistory, history.timeline, activeStates],
	);
	const batteryAttr =
		(entity.attributes as { battery_level?: number; battery?: number })
			?.battery_level ?? (entity.attributes as { battery?: number })?.battery;

	// Calculate "Time Since"
	const [timeSince, setTimeSince] = useState<string>("");
	useEffect(() => {
		const updateTime = () => {
			const diff = Math.floor((Date.now() - lastChangedMs) / 1000);
			if (diff < 60) setTimeSince(`${diff}s`);
			else if (diff < 3600) setTimeSince(`${Math.floor(diff / 60)}m`);
			else if (diff < 86400) setTimeSince(`${Math.floor(diff / 3600)}h`);
			else setTimeSince(`${Math.floor(diff / 86400)}d`);
		};
		updateTime();
		const interval = setInterval(updateTime, 60000);
		return () => clearInterval(interval);
	}, [lastChangedMs]);

	const handleOpen = () => {
		haptic.light();
		setIsOpen(true);
	};

	const Icon = isActive ? config.activeIcon : config.icon;

	return (
		<>
			<motion.div
				whileHover={{ scale: 1.02 }}
				whileTap={{ scale: 0.96 }}
				onClick={handleOpen}
				className={cn(
					"relative flex flex-col justify-between p-4 cursor-pointer overflow-hidden group select-none h-full min-h-0",
					"rounded-[24px]", // Super-ellipse
					"bg-zinc-900/40", // Tinted glass, no blur pass
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"shadow-xl shadow-black/20",
					className,
				)}
			>
				{/* Active Glow (static gradient, zero GPU blur pass) */}
				<div
					className={cn(
						"absolute inset-0 opacity-0 transition-opacity duration-500 pointer-events-none bg-gradient-to-br",
						config.gradient,
						isActive && "opacity-75",
					)}
				/>

				{/* Minimal Timeline Background (Subtle live samples only, zero background Recorder calls) */}
				{liveSamples.length >= 2 && (
					<div className="absolute inset-x-0 bottom-0 h-[40%] opacity-15 pointer-events-none grayscale group-hover:grayscale-0 transition-all duration-700 mask-image-b-gradient">
						<div className="flex items-end h-full gap-[2px] px-6 pb-6">
							{liveSamples.map((pt) => (
								<div
									key={pt.id}
									className={cn(
										"flex-1 rounded-t-sm transition-all duration-500",
										pt.value
											? "bg-white h-full opacity-80"
											: "bg-white/20 h-[10%]",
									)}
									style={{ backgroundColor: pt.value ? config.hex : undefined }}
								/>
							))}
						</div>
					</div>
				)}

				{/* Header: Minimal Icon + Label */}
				<div className="relative z-10 flex justify-between items-start pointer-events-none">
					<div className="flex min-w-0 flex-1 items-center gap-2.5">
						<Icon
							className={cn(
								"w-5 h-5 transition-colors duration-300",
								isActive
									? config.color
									: "text-zinc-500 group-hover:text-zinc-300",
							)}
							strokeWidth={2}
						/>
						<span className="text-sm font-medium text-zinc-400 group-hover:text-zinc-200 transition-colors min-w-0 truncate">
							{friendlyName.replace(" Binary Sensor", "")}
						</span>
					</div>

					{/* Tiny Status Dot (Top Right) */}
					<div
						className={cn(
							"w-1.5 h-1.5 rounded-full transition-all duration-300",
							!isActive && "bg-zinc-700",
						)}
						style={
							isActive
								? {
										backgroundColor: config.hex,
										boxShadow: `0 0 8px ${config.hex}`,
									}
								: undefined
						}
					/>
				</div>

				{/* Value Display */}
				<div className="relative z-10 mt-auto min-h-0 overflow-hidden pl-0.5 pointer-events-none">
					<div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 group-hover:-translate-y-1 transition-transform duration-500 ease-out">
						<motion.span
							className="text-2xl @[220px]:text-3xl font-light tracking-tight text-white/90 capitalize"
							key={String(isActive)}
							initial={{ scale: 1.05, opacity: 0.8 }}
							animate={{ scale: 1, opacity: 1 }}
						>
							{isActive ? config.activeLabel : config.label}
						</motion.span>
						<span className="shrink-0 text-xs font-medium text-zinc-500 bg-white/5 px-1.5 py-0.5 rounded-md border border-white/5">
							{timeSince}
						</span>
					</div>
				</div>
			</motion.div>

			{/* --- INSPECTOR DIALOG --- */}
			<Dialog open={isOpen} onOpenChange={setIsOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className={cn(
						"bg-zinc-950/95 border-white/10 p-0 overflow-hidden",
						"sm:max-w-[400px] sm:rounded-[32px] shadow-2xl",
					)}
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName}</DialogTitle>
						<DialogDescription>Status history</DialogDescription>
					</DialogHeader>

					{/* Header Section */}
					<div className="relative p-6 pb-8 overflow-hidden bg-gradient-to-b from-white/5 to-transparent">
						<div
							className={cn(
								"mx-auto w-20 h-20 rounded-full flex items-center justify-center mb-4 ring-1 ring-inset backdrop-blur-xl shadow-2xl bg-white/5 border border-white/10",
							)}
						>
							<Icon
								className={cn(
									"w-8 h-8",
									isActive ? config.color : "text-zinc-400",
								)}
							/>
						</div>

						<div className="text-center">
							<h2 className="text-lg font-semibold text-white mb-1">
								{friendlyName}
							</h2>
							<p
								className={cn(
									"text-sm font-medium inline-flex items-center gap-2 px-3 py-1 rounded-full border",
									!isActive && "bg-zinc-800/50 border-white/5 text-zinc-400",
								)}
								style={
									isActive
										? {
												backgroundColor: `${config.hex}1A`,
												borderColor: `${config.hex}40`,
												color: config.hex,
											}
										: undefined
								}
							>
								{isActive ? config.activeLabel : config.label} • {timeSince} ago
							</p>
						</div>

						<button
							onClick={() => setShowSettings(!showSettings)}
							className="absolute top-4 right-4 p-2 rounded-full hover:bg-white/10 text-zinc-500 hover:text-white transition-colors"
						>
							<Settings className="w-4 h-4" />
						</button>
					</div>

					<div className="px-6 pb-8 space-y-6">
						<AnimatePresence mode="wait">
							{showSettings ? (
								<motion.div
									key="settings"
									initial={{ opacity: 0, x: 20 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: -20 }}
									className="space-y-4"
								>
									<h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-2">
										Notifications
									</h3>
									<div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5">
										<span className="text-sm font-medium text-zinc-200">
											Alert on Change
										</span>
										<Switch />
									</div>
									<div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5">
										<span className="text-sm font-medium text-zinc-200">
											Log Activity
										</span>
										<Switch defaultChecked />
									</div>
									<button
										onClick={() => setShowSettings(false)}
										className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium mt-2"
									>
										Done
									</button>
								</motion.div>
							) : (
								<motion.div
									key="details"
									initial={{ opacity: 0, x: -20 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: 20 }}
									className="space-y-6"
								>
									{/* Activity Chart */}
									<div className="p-4 rounded-3xl bg-white/5 border border-white/5 space-y-4">
										<div className="flex items-center gap-2 mb-2">
											<History className="w-4 h-4 text-zinc-500" />
											<span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">
												Activity (24h)
											</span>
										</div>

										<div className="h-[120px] w-full">
											{history.error ? (
												<div
													role="alert"
													className="h-full flex items-center justify-center text-xs text-rose-400 text-center"
												>
													{history.error.message}
												</div>
											) : history.loading ? (
												<div className="h-full flex items-center justify-center text-xs text-zinc-500">
													Loading activity...
												</div>
											) : modalHistoryData.length === 0 ? (
												<div className="h-full flex items-center justify-center text-xs text-zinc-500">
													No state changes recorded (24h)
												</div>
											) : (
												<CanvasAreaChart
													data={modalHistoryData}
													color={config.hex}
													strokeWidth={2}
													step
													showTooltip
													areaOpacity={0.3}
												/>
											)}
										</div>
									</div>

									{/* Metadata & Recent Triggers */}
									<div className="grid grid-cols-2 gap-3">
										<div className="p-3 rounded-2xl bg-white/5 border border-white/5 flex items-center gap-3">
											<div className="p-2 rounded-full bg-green-500/10 text-green-400">
												<Battery className="w-4 h-4" />
											</div>
											<div>
												<div className="text-xs text-zinc-500">Battery</div>
												<div className="text-sm font-medium text-white">
													{typeof batteryAttr === "number"
														? `${batteryAttr}%`
														: "N/A"}
												</div>
											</div>
										</div>
										<div className="p-3 rounded-2xl bg-white/5 border border-white/5 flex items-center gap-3">
											<div className="p-2 rounded-full bg-blue-500/10 text-blue-400">
												<Activity className="w-4 h-4" />
											</div>
											<div>
												<div className="text-xs text-zinc-500">Class</div>
												<div className="text-sm font-medium text-white capitalize">
													{entity.attributes.device_class || "sensor"}
												</div>
											</div>
										</div>
									</div>

									{isOpen && !showSettings && (
										<AuroraErrorBoundary label="Activity Log">
											<EntityLogbookList
												entityId={entityId}
												hoursToShow={24}
												maxItems={10}
												className="max-h-[150px]"
											/>
										</AuroraErrorBoundary>
									)}
								</motion.div>
							)}
						</AnimatePresence>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
