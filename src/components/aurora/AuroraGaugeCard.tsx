import { type EntityName, useEntity, useHistory } from "@hakit/core";
import {
	Activity,
	Gauge,
	Info,
	Minus,
	Settings,
	TrendingDown,
	TrendingUp,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useMemo, useState } from "react";
import {
	computeHistoryStats,
	extractNumericHistoryPoints,
	useLiveSampleHistory,
} from "../../lib/historyUtils";
import { cn } from "../../lib/utils";
import { CanvasAreaChart } from "../charts/CanvasAreaChart";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";

interface AuroraGaugeCardProps {
	entityId: EntityName;
	min?: number;
	max?: number;
	unit?: string;
	className?: string;
	titleOverride?: string;
	thresholds?: Array<{
		value: number;
		label: string;
		color: string;
	}>;
	format?: (value: number) => string;
}

// --- Haptics ---
const haptic = {
	light: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	medium: () => typeof navigator !== "undefined" && navigator.vibrate?.(20),
	selection: () => typeof navigator !== "undefined" && navigator.vibrate?.(15),
};

interface GaugeVisualProps {
	size?: number;
	strokeWidth?: number;
	showValue?: boolean;
	percentage: number;
	color: string;
	formattedValue: string;
	unitLabel: string;
}

const GaugeVisual = ({
	size = 100,
	strokeWidth = 8,
	showValue = false,
	percentage,
	color,
	formattedValue,
	unitLabel,
}: GaugeVisualProps) => {
	const radius = (size - strokeWidth) / 2;
	const circumference = 2 * Math.PI * radius;
	const offset = circumference - (percentage / 100) * circumference;

	return (
		<div
			className="relative flex items-center justify-center"
			style={{ width: size, height: size }}
		>
			<svg className="w-full h-full transform -rotate-90">
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke="rgba(255,255,255,0.1)"
					strokeWidth={strokeWidth}
				/>
				<motion.circle
					initial={{ strokeDashoffset: circumference }}
					animate={{ strokeDashoffset: offset }}
					transition={{ duration: 1, ease: "easeOut" }}
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					stroke={color}
					strokeWidth={strokeWidth}
					strokeDasharray={circumference}
					strokeLinecap="round"
					className="drop-shadow-[0_0_4px_rgba(0,0,0,0.5)]"
				/>
			</svg>

			<div
				className="absolute inset-0 rounded-full blur-xl opacity-20"
				style={{
					background: `radial-gradient(circle, ${color} 0%, transparent 70%)`,
				}}
			/>

			{showValue && (
				<div className="absolute inset-0 flex flex-col items-center justify-center">
					<span className="text-2xl font-semibold text-white tracking-tighter">
						{formattedValue}
					</span>
					<span className="text-[10px] font-medium text-zinc-400 uppercase">
						{unitLabel}
					</span>
				</div>
			)}
		</div>
	);
};

export const AuroraGaugeCard: React.FC<AuroraGaugeCardProps> = ({
	entityId,
	min = 0,
	max = 100,
	unit,
	className,
	titleOverride,
	thresholds,
	format,
}) => {
	// 1. Data Hooks
	const rawEntity = useEntity(entityId, { returnNullIfNotFound: true });
	const entity = rawEntity ?? {
		state: "0",
		attributes: {
			friendly_name: titleOverride || "Gauge",
			unit_of_measurement: unit || "",
		},
	};

	// 2. State
	const [open, setOpen] = useState(false);
	const [detailView, setDetailView] = useState<"graph" | "settings">("graph");
	const [timeRange, setTimeRange] = useState<"24h" | "7d">("24h");

	// 3. Derived Metrics
	const rawValue = parseFloat(entity.state);
	const value = Number.isFinite(rawValue) ? rawValue : min;
	const percentage = Math.min(
		100,
		Math.max(0, ((value - min) / (max - min)) * 100),
	);
	const friendlyName =
		titleOverride || entity.attributes.friendly_name || "Gauge";
	const displayUnit = unit || entity.attributes.unit_of_measurement || "";

	// Threshold Logic
	const autoThresholds = useMemo(() => {
		if (thresholds) return thresholds;
		const range = max - min;
		return [
			{ value: min, label: "Normal", color: "#32ade6" }, // Cyan (Apple)
			{ value: min + range * 0.6, label: "High", color: "#ff9f0a" }, // Amber
			{ value: min + range * 0.85, label: "Critical", color: "#ff453a" }, // Red
		];
	}, [thresholds, min, max]);

	const activeThreshold = useMemo(() => {
		const sorted = [...autoThresholds].sort((a, b) => b.value - a.value);
		return (
			sorted.find((t) => value >= t.value) ||
			autoThresholds[autoThresholds.length - 1]
		);
	}, [value, autoThresholds]);

	// History Data (in-memory live samples while closed, Recorder only when modal open)
	const liveSamples = useLiveSampleHistory(
		entityId,
		Number.isFinite(rawValue) ? value : null,
	);
	const tileStats = useMemo(
		() => computeHistoryStats(liveSamples),
		[liveSamples],
	);
	const history = useHistory(entityId, {
		hoursToShow: timeRange === "24h" ? 24 : 168,
		disable: !open,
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
	const stats = useMemo(
		() => computeHistoryStats(modalHistoryData),
		[modalHistoryData],
	);

	const activeTrend = stats?.trend ?? tileStats?.trend ?? 0;
	const TrendIcon =
		activeTrend > 0 ? TrendingUp : activeTrend < 0 ? TrendingDown : Minus;

	// --- Render Components ---

	return (
		<>
			<motion.div
				layoutId={`card-${entityId}`}
				whileHover={{ scale: 1.02 }}
				whileTap={{ scale: 0.96 }}
				onClick={() => {
					haptic.light();
					setOpen(true);
				}}
				className={cn(
					"group @container relative h-full w-full select-none cursor-pointer overflow-hidden",
					"rounded-[32px]",
					"bg-zinc-900/40 backdrop-blur-3xl",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"transition-all duration-500",
					className,
				)}
			>
				{/* Inner Glow (Active State) */}
				<div
					className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${activeThreshold.color}15 0%, transparent 70%)`,
					}}
				/>

				{/* --- LAYOUT SWITCHER --- */}
				<div className="relative z-10 w-full h-full flex flex-col p-5">
					{/* Header (Always Visible) */}
					<div className="flex justify-between items-start mb-2 shrink-0">
						<div className="flex items-center gap-2.5">
							<div className="p-1.5 rounded-lg bg-white/5 ring-1 ring-white/5">
								<Gauge
									className="w-4 h-4 transition-colors duration-300"
									style={{ color: activeThreshold.color }}
								/>
							</div>
							<span className="text-sm font-medium text-zinc-400 group-hover:text-zinc-200 transition-colors truncate max-w-[100px] @[280px]:max-w-[180px]">
								{friendlyName}
							</span>
						</div>

						{/* Status Indicator */}
						<div
							className={cn(
								"flex items-center gap-1.5 transition-colors",
								"@[280px]:px-2 @[280px]:py-0.5 @[280px]:rounded-full @[280px]:bg-white/5 @[280px]:border @[280px]:border-white/5",
								percentage > 80 ? "bg-red-500/10 border-red-500/20" : "",
							)}
						>
							<div
								className={cn(
									"w-1.5 h-1.5 rounded-full",
									percentage > 80 ? "animate-pulse" : "",
								)}
								style={{ backgroundColor: activeThreshold.color }}
							/>
							<span className="hidden @[280px]:block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
								{activeThreshold.label}
							</span>
						</div>
					</div>

					{/* --- SMALL LAYOUT (Default) --- */}
					<div className="flex-1 flex flex-col gap-4 items-center justify-end @[280px]:hidden">
						<div className="flex flex-col items-center">
							<div className="flex items-baseline gap-1">
								<span className="text-4xl font-light tracking-tight text-white/90">
									{format ? format(value) : value.toFixed(0)}
								</span>
								<span className="text-sm font-medium text-zinc-500 mb-1">
									{displayUnit}
								</span>
							</div>
							<span
								className="text-xs font-medium text-zinc-500"
								style={{ color: activeThreshold.color }}
							>
								{activeThreshold.label}
							</span>
						</div>
						<div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden relative">
							<motion.div
								className="absolute inset-y-0 left-0 rounded-full"
								initial={{ width: 0 }}
								animate={{ width: `${percentage}%` }}
								transition={{ duration: 1, ease: "easeOut" }}
								style={{
									backgroundColor: activeThreshold.color,
									boxShadow: `0 0 10px ${activeThreshold.color}60`,
								}}
							/>
						</div>
					</div>

					{/* --- WIDE LAYOUT (Container Query > 280px) --- */}
					<div className="hidden @[280px]:flex flex-col w-full h-full relative">
						{/* Metrics Row (Middle) */}
						<div className="flex flex-col mt-4 z-20 pointer-events-none">
							<div className="flex items-baseline gap-2">
								<span className="text-6xl font-light tracking-tighter text-white drop-shadow-lg">
									{format ? format(value) : value.toFixed(0)}
								</span>
								<span className="text-xl font-medium text-zinc-500 mb-1">
									{displayUnit}
								</span>
							</div>

							{/* Trend / Threshold Indicator */}
							<div className="flex items-center gap-2 mt-1">
								<div
									className={cn(
										"flex items-center text-sm font-medium px-2 py-0.5 rounded-md bg-zinc-900/80 border border-white/10",
										activeTrend > 0
											? "text-green-400"
											: activeTrend < 0
												? "text-red-400"
												: "text-zinc-300",
									)}
								>
									<TrendIcon className="w-3.5 h-3.5 mr-1.5" />
									{liveSamples.length >= 2
										? `${activeTrend >= 0 ? "+" : ""}${activeTrend.toFixed(1)} ${displayUnit}`
										: activeThreshold.label}
								</div>
							</div>
						</div>

						{/* Hero Chart (Bottom Fills Space) */}
						{liveSamples.length >= 2 && (
							<div className="absolute -bottom-5 -right-5 -left-5 h-[65%] opacity-80 mix-blend-lighten pointer-events-none">
								<CanvasAreaChart
									data={liveSamples}
									color={activeThreshold.color}
									strokeWidth={3}
									areaOpacity={0.4}
								/>
							</div>
						)}
					</div>
				</div>
			</motion.div>

			{/* --- INSPECTOR MODAL (Unchanged) --- */}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="max-w-[420px] p-0 bg-[#161618]/95 border border-white/10 rounded-[40px] shadow-2xl overflow-hidden"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName}</DialogTitle>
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
									{format ? format(value) : value.toFixed(1)}
									<span className="text-xl text-zinc-500 font-medium">
										{displayUnit}
									</span>
								</h2>
								<span className="text-zinc-400 font-medium">
									{friendlyName}
								</span>
							</div>
							<button
								onClick={() => {
									haptic.light();
									setDetailView((v) => (v === "graph" ? "settings" : "graph"));
								}}
								className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors border border-white/5"
							>
								{detailView === "graph" ? (
									<Settings className="w-5 h-5 text-zinc-400" />
								) : (
									<Activity className="w-5 h-5 text-zinc-400" />
								)}
							</button>
						</div>

						{/* Main Visual - Large Arc Gauge in Modal */}
						<div className="flex justify-center py-6 relative">
							<GaugeVisual
								size={220}
								strokeWidth={16}
								percentage={percentage}
								color={activeThreshold.color}
								formattedValue={format ? format(value) : value.toFixed(0)}
								unitLabel={displayUnit}
							/>
							<div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pt-8">
								<span className="text-4xl font-light text-white">
									{percentage.toFixed(0)}%
								</span>
								<span
									className="text-xs font-bold uppercase tracking-wider mt-1 px-2 py-0.5 rounded-md bg-white/10 border border-white/5"
									style={{ color: activeThreshold.color }}
								>
									{activeThreshold.label}
								</span>
							</div>
						</div>

						{/* Content Switcher */}
						<AnimatePresence mode="wait">
							{detailView === "graph" ? (
								<motion.div
									key="graph"
									initial={{ opacity: 0, y: 20 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: -20 }}
									className="flex-1 flex flex-col bg-black/20"
								>
									{/* Stats Row */}
									<div className="grid grid-cols-3 gap-px bg-white/5 border-y border-white/5">
										<div className="p-4 flex flex-col items-center bg-[#161618]/50">
											<span className="text-[10px] font-bold text-zinc-500 uppercase">
												Min
											</span>
											<span className="text-lg font-light text-white">
												{stats
													? format
														? format(stats.min)
														: stats.min.toFixed(0)
													: "--"}
											</span>
										</div>
										<div className="p-4 flex flex-col items-center bg-[#161618]/50">
											<span className="text-[10px] font-bold text-zinc-500 uppercase">
												Avg
											</span>
											<span className="text-lg font-light text-white">
												{stats
													? format
														? format(stats.avg)
														: stats.avg.toFixed(0)
													: "--"}
											</span>
										</div>
										<div className="p-4 flex flex-col items-center bg-[#161618]/50">
											<span className="text-[10px] font-bold text-zinc-500 uppercase">
												Max
											</span>
											<span className="text-lg font-light text-white">
												{stats
													? format
														? format(stats.max)
														: stats.max.toFixed(0)
													: "--"}
											</span>
										</div>
									</div>

									{/* Chart Area */}
									<div className="h-[200px] w-full mt-4 relative px-4 pb-4">
										{history.error ? (
											<div
												role="alert"
												className="h-full flex items-center justify-center text-xs text-rose-400 text-center"
											>
												History unavailable: {history.error.message}
											</div>
										) : history.loading ? (
											<div className="h-full flex items-center justify-center text-xs text-zinc-500">
												Loading history...
											</div>
										) : modalHistoryData.length === 0 ? (
											<div className="h-full flex items-center justify-center text-xs text-zinc-500">
												No recorded history ({timeRange})
											</div>
										) : (
											<CanvasAreaChart
												data={modalHistoryData}
												color={activeThreshold.color}
												strokeWidth={2}
												showGrid
												showTooltip
												areaOpacity={0.4}
											/>
										)}

										{/* Time Toggle */}
										<div className="absolute top-0 right-6 flex bg-white/5 rounded-lg p-0.5 border border-white/5">
											<button
												onClick={() => setTimeRange("24h")}
												className={cn(
													"px-2 py-0.5 text-[10px] font-medium rounded-md transition-all",
													timeRange === "24h"
														? "bg-white/10 text-white"
														: "text-zinc-500",
												)}
											>
												24h
											</button>
											<button
												onClick={() => setTimeRange("7d")}
												className={cn(
													"px-2 py-0.5 text-[10px] font-medium rounded-md transition-all",
													timeRange === "7d"
														? "bg-white/10 text-white"
														: "text-zinc-500",
												)}
											>
												7d
											</button>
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
										Thresholds
									</h3>
									<div className="space-y-3">
										{autoThresholds.map((t) => (
											<div
												key={`${t.label}-${t.value}`}
												className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5"
											>
												<div className="flex items-center gap-3">
													<div
														className="w-3 h-3 rounded-full"
														style={{ backgroundColor: t.color }}
													/>
													<span className="text-sm text-zinc-300">
														{t.label}
													</span>
												</div>
												<span className="font-mono text-sm text-zinc-400">
													≥ {format ? format(t.value) : t.value}
												</span>
											</div>
										))}
									</div>

									<div className="mt-8 p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 flex gap-3">
										<Info className="w-5 h-5 text-blue-400 shrink-0" />
										<p className="text-xs text-blue-200 leading-relaxed">
											Thresholds are automatically calculated based on min/max
											values unless manually overridden in configuration.
										</p>
									</div>
								</motion.div>
							)}
						</AnimatePresence>
					</motion.div>
				</DialogContent>
			</Dialog>
		</>
	);
};
