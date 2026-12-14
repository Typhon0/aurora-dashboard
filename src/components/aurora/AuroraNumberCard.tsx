import { type EntityName, useEntity, useHass, useHistory } from "@hakit/core";
import {
	Activity,
	Gauge,
	Hash,
	Minus,
	Percent,
	Plus,
	Thermometer,
} from "lucide-react";
import { AnimatePresence, motion, useMotionValue } from "motion/react";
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
import { Slider } from "../ui/slider";

interface AuroraNumberCardProps {
	entityId: EntityName;
	className?: string;
	titleOverride?: string;
}

// --- Haptics ---
const hapticLight = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(10);
};

const hapticSelection = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(15);
};

const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};

// --- Icon Mapping ---
const getIconForUnit = (unit?: string, deviceClass?: string) => {
	if (deviceClass === "temperature" || unit?.includes("°")) return Thermometer;
	if (deviceClass === "humidity" || unit === "%") return Percent;
	if (deviceClass === "pressure" || unit?.includes("Pa")) return Gauge;
	if (unit === "W" || unit === "kW") return Activity;
	return Hash;
};

const getColorForUnit = (unit?: string) => {
	if (unit?.includes("°")) return "text-orange-400"; // Temp
	if (unit === "%") return "text-cyan-400"; // Generic Percent
	if (unit?.includes("W")) return "text-amber-400"; // Power
	return "text-indigo-400"; // Default
};

const getGradientForUnit = (unit?: string) => {
	if (unit?.includes("°")) return "from-orange-500/20 to-transparent";
	if (unit === "%") return "from-cyan-500/20 to-transparent";
	if (unit?.includes("W")) return "from-amber-500/20 to-transparent";
	return "from-indigo-500/20 to-transparent";
};

export const AuroraNumberCard: React.FC<AuroraNumberCardProps> = ({
	entityId,
	className,
	titleOverride,
}) => {
	const rawEntity = useEntity((entityId || "__none__.number") as EntityName, {
		returnNullIfNotFound: true,
	});
	const entity = rawEntity ?? {
		state: "50",
		attributes: {
			friendly_name: titleOverride || "Number",
			min: 0,
			max: 100,
			step: 1,
			unit_of_measurement: "",
			device_class: undefined,
		},
	};

	const domain = (entityId || "number.unknown").split(".")[0];
	const serviceDomain = domain === "input_number" ? "input_number" : "number";

	// Entity Attributes
	const min = Number(entity.attributes.min) || 0;
	const max = Number(entity.attributes.max) || 100;
	const step = Number(entity.attributes.step) || 1;
	const unit = entity.attributes.unit_of_measurement || "";
	const deviceClass = entity.attributes.device_class;
	const friendlyName =
		titleOverride || entity.attributes.friendly_name || "Number";

	// State
	const [open, setOpen] = useState(false);
	const [localValue, setLocalValue] = useState<number | null>(null);
	const [isDragging, setIsDragging] = useState(false);
	const [activeTab, setActiveTab] = useState<
		"control" | "history" | "settings"
	>("control");

	const history = useHistory((entityId || "number.unknown") as EntityName, {
		hoursToShow: 24,
		disable: !open || !entityId,
		forceNumeric: true,
	});
	const historyPoints = useMemo(
		() => extractNumericHistoryPoints(history.entityHistory, history.timeline),
		[history.entityHistory, history.timeline],
	);

	// Motion Values for Drag Interaction
	const dragY = useMotionValue(0);
	const startDragValue = useRef(0);
	const startDragY = useRef(0);

	// Derived
	const serverValue = parseFloat(entity.state);
	const currentValue = localValue ?? (isNaN(serverValue) ? min : serverValue);
	const percentage = Math.min(
		100,
		Math.max(0, ((currentValue - min) / (max - min)) * 100),
	);

	const Icon = getIconForUnit(unit, deviceClass);
	const iconColorClass = getColorForUnit(unit);
	const bgGradientClass = getGradientForUnit(unit);

	// Debounced Update
	const updateTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

	const commitValue = useCallback(
		(val: number) => {
			if (!entityId) return;
			const clamped = Math.min(max, Math.max(min, Number(val.toFixed(2))));

			if (updateTimeout.current) clearTimeout(updateTimeout.current);
			updateTimeout.current = setTimeout(() => {
				const { callService } = useHass.getState().helpers;
				const call =
					serviceDomain === "input_number"
						? callService({
								domain: "input_number",
								service: "set_value",
								target: entityId,
								serviceData: { value: clamped },
							})
						: callService({
								domain: "number",
								service: "set_value",
								target: entityId,
								serviceData: { value: String(clamped) },
							});
				void call.catch((err: unknown) => {
					toast.error("Failed to set value");
					console.error(err);
				});
			}, 300);
		},
		[serviceDomain, entityId, min, max],
	);

	// --- Tile Drag Logic ---
	const isPointerDown = useRef(false);
	const handlePointerDown = (e: React.PointerEvent) => {
		// Right/middle clicks only open the inspector, never start a drag.
		if ("button" in e && typeof e.button === "number" && e.button !== 0) return;
		// Prevent dialog opening if we are going to drag
		// We'll use a threshold to distinguish tap vs drag
		isPointerDown.current = true;
		startDragY.current = e.clientY;
		startDragValue.current = currentValue;
		setIsDragging(false);
	};

	const handlePointerMove = (e: React.PointerEvent) => {
		if (e.buttons !== 1) return;

		const deltaY = startDragY.current - e.clientY;

		// Threshold for drag detection
		if (!isDragging && Math.abs(deltaY) > 10) {
			setIsDragging(true);
			dragY.set(0);
			if (typeof navigator !== "undefined" && navigator.vibrate)
				navigator.vibrate(10);
		}

		if (isDragging) {
			e.preventDefault();
			// Sensitivity: Full height of screen (approx 1000px) = 100% of range?
			// Let's make it faster: 200px = full range
			const pxRange = 300;
			const valueRange = max - min;
			const deltaValue = (deltaY / pxRange) * valueRange;

			let nextValue = startDragValue.current + deltaValue;

			// Snap to step
			if (step) {
				nextValue = Math.round(nextValue / step) * step;
			}

			nextValue = Math.max(min, Math.min(max, nextValue));

			if (nextValue !== currentValue) {
				setLocalValue(nextValue);
				// Haptic on step change
				if (Math.abs(nextValue - currentValue) >= step) {
					hapticSelection();
				}
			}
		}
	};

	const handlePointerUp = (e: React.PointerEvent) => {
		if (typeof e.button === "number" && e.button !== 0) {
			isPointerDown.current = false;
			return;
		}
		if (!isPointerDown.current) return;
		isPointerDown.current = false;
		if (isDragging) {
			commitValue(currentValue);
			setIsDragging(false);
			hapticSuccess();
		} else {
			// It was a tap
			setOpen(true);
			hapticLight();
		}
	};

	const handlePointerLeave = () => {
		if (!isPointerDown.current) return;
		isPointerDown.current = false;
		if (isDragging) {
			commitValue(currentValue);
			setIsDragging(false);
			hapticSuccess();
		}
	};

	// Chart Config
	const chartOptions = useMemo(
		() => ({
			animation: false,
			grid: { top: 20, right: 10, bottom: 20, left: 40 },
			tooltip: {
				trigger: "axis",
				backgroundColor: "rgba(24, 24, 27, 0.9)",
				borderColor: "#333",
				textStyle: { color: "#fff" },
			},
			xAxis: {
				type: "category",
				show: false,
				data: historyPoints.map((d) => d.time ?? ""),
			},
			yAxis: {
				type: "value",
				splitLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
				axisLabel: { color: "#71717A" },
			},
			series: [
				{
					data: historyPoints.map((d) => d.value),
					type: "line",
					smooth: true,
					symbol: "none",
					lineStyle: { color: "#6366F1", width: 3 },
					areaStyle: {
						color: {
							type: "linear",
							x: 0,
							y: 0,
							x2: 0,
							y2: 1,
							colorStops: [
								{ offset: 0, color: "rgba(99,102,241,0.3)" },
								{ offset: 1, color: "transparent" },
							],
						},
					},
				},
			],
		}),
		[historyPoints],
	);

	if (!entityId) return null;

	return (
		<>
			{/* --- TILE --- */}
			<motion.div
				initial={{ opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				transition={{ duration: 0.4 }}
				className="relative h-full select-none touch-none"
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerUp}
				onPointerLeave={handlePointerLeave}
				onPointerCancel={handlePointerLeave}
				onContextMenu={(e) => {
					e.preventDefault();
					isPointerDown.current = false;
					setOpen(true);
				}}
			>
				<motion.div
					whileHover={{ scale: 1.02 }}
					whileTap={{ scale: 0.96 }}
					className={cn(
						"relative h-full min-h-0 w-full flex flex-col justify-between p-4 cursor-pointer overflow-hidden",
						"rounded-[24px]", // Super-ellipse
						"bg-zinc-900/40", // Tinted glass, no blur pass
						"border border-white/5 ring-1 ring-white/10 ring-inset", // Neo-Borders
						"group transition-all duration-500",
						isDragging ? "cursor-ns-resize shadow-2xl scale-[1.02]" : "",
						className,
					)}
				>
					{/* Background Level Indicator (Vertical Fill) */}
					<div
						className="absolute bottom-0 left-0 right-0 transition-all duration-300 ease-out bg-white/5 pointer-events-none"
						style={{
							height: `${percentage}%`,
							opacity: percentage > 0 ? 1 : 0,
							borderTop: "1px solid rgba(255,255,255,0.1)",
						}}
					/>

					{/* Active Glow (static gradient, zero GPU blur pass) */}
					<div
						className={cn(
							"absolute inset-0 opacity-0 transition-opacity duration-500 pointer-events-none bg-gradient-to-br",
							bgGradientClass,
							currentValue > min && "opacity-75",
						)}
					/>

					{/* Drag Overlay Hint */}
					<div
						className={cn(
							"absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[2px] opacity-0 transition-opacity pointer-events-none z-20",
							isDragging && "opacity-100",
						)}
					>
						<div className="flex flex-col items-center gap-2">
							<div className="w-1 h-8 rounded-full bg-white/50" />
							<span className="text-xs font-bold text-white uppercase tracking-widest">
								{currentValue}
							</span>
							<div className="w-1 h-8 rounded-full bg-white/50" />
						</div>
					</div>

					{/* Header: Minimal Icon + Label */}
					<div className="relative z-10 flex justify-between items-start pointer-events-none">
						<div className="flex min-w-0 flex-1 items-center gap-2.5">
							<Icon
								className={cn(
									"w-5 h-5 transition-colors duration-300",
									iconColorClass,
								)}
								strokeWidth={2}
							/>
							<span className="text-sm font-medium text-zinc-400 group-hover:text-zinc-200 transition-colors min-w-0 truncate">
								{friendlyName}
							</span>
						</div>
					</div>

					{/* Value Display */}
					<div className="relative z-10 mt-auto min-h-0 overflow-hidden pl-0.5 pointer-events-none">
						<div className="flex items-baseline gap-1 group-hover:-translate-y-1 transition-transform duration-500 ease-out">
							<motion.span
								className="text-3xl font-light tracking-tight text-white/90"
								key={currentValue} // Micro-animation on change
								initial={{ scale: 1.1, color: "white" }}
								animate={{ scale: 1, color: "rgba(255,255,255,0.9)" }}
								transition={{ duration: 0.1 }}
							>
								{currentValue}
							</motion.span>
							<span className="text-base font-medium text-zinc-400 mb-1">
								{unit}
							</span>
						</div>
					</div>
				</motion.div>
			</motion.div>

			{/* --- INSPECTOR DIALOG --- */}
			<Dialog
				open={open}
				onOpenChange={(v) => {
					if (!v) setLocalValue(null); // Reset optimistic state
					setOpen(v);
				}}
			>
				<DialogContent className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/5 shadow-2xl sm:max-w-[420px] sm:rounded-[28px] p-0 overflow-hidden gap-0">
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName}</DialogTitle>
						<DialogDescription>Ajuster la valeur</DialogDescription>
					</DialogHeader>

					{/* Header */}
					<div className="relative pt-8 pb-6 px-6 flex flex-col items-center justify-center border-b border-white/5 bg-gradient-to-b from-white/5 to-transparent">
						<div
							className={cn(
								"w-20 h-20 rounded-full flex items-center justify-center mb-4 relative ring-1 ring-inset backdrop-blur-xl shadow-2xl bg-white/5 border border-white/10",
							)}
						>
							<Icon className={cn("w-8 h-8", iconColorClass)} />
						</div>
						<h2 className="text-lg font-semibold text-white">{friendlyName}</h2>
						<div className="flex items-baseline gap-1 mt-1">
							<span className="text-3xl font-bold text-white">
								{currentValue}
							</span>
							<span className="text-sm text-zinc-500">{unit}</span>
						</div>
					</div>

					{/* Tabs */}
					<div className="flex p-1 mx-6 my-4 bg-zinc-800/50 rounded-xl border border-white/5">
						<button
							onClick={() => setActiveTab("control")}
							className={cn(
								"flex-1 py-2 text-xs font-medium rounded-lg transition-all",
								activeTab === "control"
									? "bg-zinc-700 text-white shadow-sm"
									: "text-zinc-400 hover:text-zinc-200",
							)}
						>
							Contrôle
						</button>
						<button
							onClick={() => setActiveTab("history")}
							className={cn(
								"flex-1 py-2 text-xs font-medium rounded-lg transition-all",
								activeTab === "history"
									? "bg-zinc-700 text-white shadow-sm"
									: "text-zinc-400 hover:text-zinc-200",
							)}
						>
							Historique
						</button>
						<button
							onClick={() => setActiveTab("settings")}
							className={cn(
								"flex-1 py-2 text-xs font-medium rounded-lg transition-all",
								activeTab === "settings"
									? "bg-zinc-700 text-white shadow-sm"
									: "text-zinc-400 hover:text-zinc-200",
							)}
						>
							Réglages
						</button>
					</div>

					{/* Content */}
					<div className="px-6 pb-8 min-h-[250px]">
						<AnimatePresence mode="wait">
							{activeTab === "control" && (
								<motion.div
									key="control"
									initial={{ opacity: 0, y: 10 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: -10 }}
									className="flex flex-col gap-8 py-4"
								>
									{/* Large Slider */}
									<div className="relative h-12 w-full flex items-center">
										<Slider
											value={[currentValue]}
											min={min}
											max={max}
											step={step}
											onValueChange={(vals) => {
												setLocalValue(vals[0]);
												hapticSelection();
											}}
											onValueCommit={(vals) => {
												commitValue(vals[0]);
												hapticSuccess();
											}}
											className={cn(
												"cursor-pointer",
												// Dynamic slider coloring would be nice but default neutral is clean too
											)}
										/>
									</div>

									{/* Quick Actions */}
									<div className="grid grid-cols-3 gap-3">
										<button
											onClick={() =>
												commitValue(Math.max(min, currentValue - step))
											}
											className="h-12 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-300 border border-white/5 active:scale-95 transition-all"
										>
											<Minus className="w-5 h-5" />
										</button>
										<button
											onClick={() =>
												commitValue(Math.min(max, currentValue + step))
											}
											className="h-12 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-300 border border-white/5 active:scale-95 transition-all"
										>
											<Plus className="w-5 h-5" />
										</button>
										<button
											onClick={() => commitValue(min)}
											className="h-12 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-400 border border-white/5 active:scale-95 transition-all text-xs font-medium"
										>
											RESET
										</button>
									</div>

									<div className="flex justify-between text-xs text-zinc-500 px-1">
										<span>Min: {min}</span>
										<span>Max: {max}</span>
									</div>
								</motion.div>
							)}

							{activeTab === "history" && (
								<div className="h-[220px] w-full">
									{history.error ? (
										<div
											role="alert"
											className="h-full flex items-center justify-center text-xs text-rose-400 text-center"
										>
											{history.error.message}
										</div>
									) : history.loading ? (
										<div className="h-full flex items-center justify-center text-xs text-zinc-500">
											Loading history...
										</div>
									) : historyPoints.length === 0 ? (
										<div className="h-full flex items-center justify-center text-xs text-zinc-500">
											No recorded values in the last 24h.
										</div>
									) : (
										<ReactECharts
											option={chartOptions}
											style={{ height: "100%", width: "100%" }}
											opts={{ renderer: "canvas" }}
										/>
									)}
								</div>
							)}

							{activeTab === "settings" && (
								<motion.div
									key="settings"
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									className="flex flex-col gap-4 text-zinc-400"
								>
									<div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
										<span className="text-sm font-medium">Pas (Step)</span>
										<span className="text-white font-mono">{step}</span>
									</div>
									<div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
										<span className="text-sm font-medium">Unité</span>
										<span className="text-white font-mono">{unit || "-"}</span>
									</div>
									<p className="text-xs text-center mt-4 text-zinc-600">
										Configuration gérée par Home Assistant.
									</p>
								</motion.div>
							)}
						</AnimatePresence>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
