import { type EntityName, useEntity, useService } from "@hakit/core";
import {
	Activity,
	ChevronLeft,
	Droplets,
	Fan,
	Flame,
	Leaf,
	Lock,
	Minus,
	Moon,
	Plus,
	Power,
	RefreshCw,
	Settings,
	Snowflake,
	Sun,
	Thermometer,
	Wind,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useMemo, useRef, useState } from "react";
import { describeRoomStatus } from "../../lib/roomStatus";
import { cn } from "../../lib/utils";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { Slider } from "../ui/slider";

interface AuroraClimateProps {
	entityId: EntityName;
	className?: string;
	stepOverride?: number;
	/** Schedule that owns this thermostat: shows `Planning actif` / `éco`. */
	scheduleEntityId?: EntityName;
	titleOverride?: string;
}

// --- Haptics ---
const haptic = {
	light: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	medium: () => typeof navigator !== "undefined" && navigator.vibrate?.(20),
	success: () =>
		typeof navigator !== "undefined" && navigator.vibrate?.([10, 30, 10]),
};

// --- Config ---
const getModeConfig = (mode?: string) => {
	switch (mode) {
		case "heat":
			return {
				icon: Flame,
				color: "#f97316", // Orange-500
				label: "Heating",
				fillColor: "bg-orange-500",
				text: "text-orange-400",
			};
		case "cool":
			return {
				icon: Snowflake,
				color: "#06b6d4", // Cyan-500
				label: "Cooling",
				fillColor: "bg-cyan-500",
				text: "text-cyan-400",
			};
		case "heat_cool":
		case "auto":
			return {
				icon: RefreshCw,
				color: "#10b981", // Emerald-500
				label: "Auto",
				fillColor: "bg-emerald-500",
				text: "text-emerald-400",
			};
		case "fan_only":
			return {
				icon: Fan,
				color: "#0ea5e9", // Sky-500
				label: "Fan",
				fillColor: "bg-sky-500",
				text: "text-sky-400",
			};
		case "dry":
			return {
				icon: Droplets,
				color: "#a855f7", // Purple-500
				label: "Dry",
				fillColor: "bg-purple-500",
				text: "text-purple-400",
			};
		default:
			return {
				icon: Power,
				color: "#71717a", // Zinc-400
				label: "Off",
				fillColor: "bg-zinc-700",
				text: "text-zinc-500",
			};
	}
};

export function AuroraClimateCard({
	entityId,
	className,
	stepOverride,
	scheduleEntityId,
	titleOverride,
}: AuroraClimateProps) {
	const entity = useEntity(entityId);
	const schedule = useEntity(
		(scheduleEntityId ?? "__none__.schedule") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const climate = useService("climate");
	const [open, setOpen] = useState(false);
	const [view, setView] = useState<"controls" | "settings">("controls");

	// Attributes
	const attrs = entity.attributes;
	const hvacMode = entity.state;
	const isDead = ["unavailable", "unknown", ""].includes(
		String(hvacMode ?? "")
			.trim()
			.toLowerCase(),
	);
	const hvacAction = attrs.hvac_action;
	const humidity = attrs.current_humidity;

	const minTemp = (attrs.min_temp as number) || 7;
	const maxTemp = (attrs.max_temp as number) || 35;
	const step = stepOverride || (attrs.target_temp_step as number) || 0.5;
	const currentTemp = attrs.current_temperature as number | undefined;

	const targetTemp = attrs.temperature as number;
	const targetLow = attrs.target_temp_low as number;
	const targetHigh = attrs.target_temp_high as number;
	const isRangeMode =
		hvacMode === "heat_cool" ||
		(hvacMode === "auto" && targetLow !== undefined);

	const supportedModes = (attrs.hvac_modes as string[]) || ["off", "heat"];
	const fanModes = (attrs.fan_modes as string[]) || [];
	const presetModes = (attrs.preset_modes as string[]) || [];
	const currentFanMode = attrs.fan_mode;
	const currentPresetMode = attrs.preset_mode;

	const scheduleStatus = describeRoomStatus(String(schedule?.state ?? ""), "");
	const config = getModeConfig(hvacMode);
	const ModeIcon = config.icon;
	const isActive = hvacMode !== "off";

	// --- DRAG LOGIC ---
	const [localValue, setLocalValue] = useState<number | null>(null);
	const [isDragging, setIsDragging] = useState(false);
	const startDragY = useRef<number>(0);
	const startDragVal = useRef<number>(0);

	// To update value during drag
	const currentDisplayValue =
		localValue ?? (isRangeMode ? targetHigh : targetTemp || minTemp);

	const handleTempChange = useCallback(
		async (val: number, type: "low" | "high" | "single" = "single") => {
			if (isRangeMode) {
				const newLow = type === "low" ? val : targetLow;
				const newHigh = type === "high" ? val : targetHigh;
				if (newLow && newHigh) {
					await climate.setTemperature({
						target: entityId,
						serviceData: { target_temp_low: newLow, target_temp_high: newHigh },
					});
				}
			} else {
				await climate.setTemperature({
					target: entityId,
					serviceData: { temperature: val },
				});
			}
		},
		[climate, entityId, isRangeMode, targetLow, targetHigh],
	);

	const handleRangeChange = useCallback(
		async (values: number[]) => {
			if (values.length !== 2) return;
			const [low, high] = values;
			if (low !== targetLow || high !== targetHigh) {
				await climate.setTemperature({
					target: entityId,
					serviceData: { target_temp_low: low, target_temp_high: high },
				});
			}
		},
		[climate, entityId, targetLow, targetHigh],
	);

	const handleModeChange = async (mode: string) => {
		haptic.medium();
		await climate.setHvacMode({
			target: entityId,
			serviceData: { hvac_mode: mode },
		});
	};

	const handleFanModeChange = async (mode: string) => {
		haptic.light();
		await climate.setFanMode({
			target: entityId,
			serviceData: { fan_mode: mode },
		});
	};

	const handlePresetChange = async (mode: string) => {
		haptic.light();
		await climate.setPresetMode({
			target: entityId,
			serviceData: { preset_mode: mode },
		});
	};

	// --- POINTER HANDLERS (Drag on Card) ---
	const isPointerDown = useRef(false);
	const handlePointerDown = (e: React.PointerEvent) => {
		// Right/middle clicks only open the inspector, never start a drag.
		if ("button" in e && typeof e.button === "number" && e.button !== 0) return;
		isPointerDown.current = true;
		// We start tracking, but don't claim 'dragging' yet until threshold
		if (!isActive || isRangeMode) return; // Disable drag for off/range for simplicity initially

		startDragY.current = e.clientY;
		startDragVal.current = targetTemp || minTemp;
		setIsDragging(false);
	};

	const handlePointerMove = (e: React.PointerEvent) => {
		if (!isActive || isRangeMode) return;
		if (e.buttons !== 1) return;

		const deltaY = startDragY.current - e.clientY;

		// Threshold to detect drag vs tap
		if (!isDragging && Math.abs(deltaY) > 10) {
			setIsDragging(true);
			haptic.light();
		}

		if (isDragging) {
			e.preventDefault();
			const pxRange = 300; // sensitivity
			const valRange = maxTemp - minTemp;
			const deltaVal = (deltaY / pxRange) * valRange;

			let nextVal = startDragVal.current + deltaVal;

			// Snap to step
			nextVal = Math.round(nextVal / step) * step;
			nextVal = Math.max(minTemp, Math.min(maxTemp, nextVal));

			if (nextVal !== currentDisplayValue) {
				setLocalValue(nextVal);
				// Haptic feedback on step change
				if (Math.abs(nextVal - (localValue || startDragVal.current)) >= step) {
					// Throttle haptic?
					// haptic.light();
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
			if (localValue !== null) {
				handleTempChange(localValue);
				haptic.success();
			}
			setIsDragging(false);
			setLocalValue(null);
		} else {
			// It was a tap
			if (
				!isActive ||
				isRangeMode ||
				Math.abs(startDragY.current - e.clientY) < 10
			) {
				haptic.light();
				setOpen(true);
			}
		}
	};

	const handlePointerLeave = () => {
		if (!isPointerDown.current) return;
		isPointerDown.current = false;
		if (isDragging) {
			if (localValue !== null) {
				handleTempChange(localValue);
				haptic.success();
			}
			setIsDragging(false);
			setLocalValue(null);
		}
	};

	// Visual Fill
	const fillPercentage = useMemo(() => {
		if (!isActive) return 0;
		const val =
			localValue ?? (isRangeMode ? targetHigh : targetTemp || minTemp);
		return Math.min(
			100,
			Math.max(0, ((val - minTemp) / (maxTemp - minTemp)) * 100),
		);
	}, [
		isActive,
		isRangeMode,
		targetHigh,
		targetTemp,
		minTemp,
		maxTemp,
		localValue,
	]);

	return (
		<>
			<motion.div
				initial={{ opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				whileTap={{ scale: 0.98 }}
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
				className={cn(
					"group @container relative h-full min-h-0 w-full select-none cursor-pointer overflow-hidden touch-none p-4",
					"rounded-[24px] bg-zinc-950 border border-white/5",
					className,
				)}
			>
				<div className="absolute inset-0 z-0 flex flex-col justify-end">
					{isActive && (
						<motion.div
							className={cn("w-full opacity-20", config.fillColor)}
							initial={{ height: "0%" }}
							animate={{ height: `${fillPercentage}%` }}
							transition={
								isDragging
									? { duration: 0 }
									: { type: "spring", stiffness: 50, damping: 15 }
							}
						/>
					)}
				</div>

				{/* Drag Overlay Hint */}
				<div
					className={cn(
						"absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity pointer-events-none z-20",
						isDragging && "opacity-100",
					)}
				>
					<div className="flex flex-col items-center gap-2">
						<div className="w-1 h-8 rounded-full bg-white/50" />
						<span className="text-3xl font-bold text-white tracking-widest tabular-nums">
							{localValue?.toFixed(1) || targetTemp}
						</span>
						<div className="w-1 h-8 rounded-full bg-white/50" />
					</div>
				</div>

				<div className="relative z-10 w-full h-full min-h-0 overflow-hidden flex flex-col">
					<div className="flex justify-between items-start pointer-events-none">
						<ModeIcon
							className={cn(
								"w-6 h-6 transition-colors",
								isActive ? config.text : "text-zinc-600",
							)}
						/>
						{currentTemp != null && (
							<span className="text-xs font-semibold text-zinc-500 tabular-nums">
								{currentTemp}° <span className="text-zinc-600">IN</span>
							</span>
						)}
					</div>

					<div className="flex-1 flex flex-col justify-center items-center pointer-events-none">
						{isDead || hvacMode === "off" ? (
							<span
								className={cn(
									"font-light tracking-tight leading-none",
									"text-2xl @[180px]:text-3xl",
									"text-zinc-500",
								)}
							>
								{isDead ? "Arrêt" : "Standby"}
							</span>
						) : (
							<div className="flex items-start -space-x-1">
								<span
									className={cn(
										"font-light tracking-tighter tabular-nums leading-none",
										"text-3xl @[180px]:text-4xl",
										isActive ? "text-white" : "text-zinc-600",
									)}
								>
									{localValue ??
										(isRangeMode
											? `${targetLow}-${targetHigh}`
											: `${targetTemp || minTemp}`)}
								</span>
								<span
									className={cn(
										"text-base font-medium mt-1",
										isActive ? "text-zinc-400" : "text-zinc-700",
									)}
								>
									°
								</span>
							</div>
						)}
						{isActive && !isRangeMode && (
							<div className="h-1 w-8 rounded-full bg-white/10 mt-2 opacity-0 group-hover:opacity-100 transition-opacity" />
						)}
					</div>

					<div className="mt-auto pointer-events-none">
						<div className="text-sm font-medium text-zinc-400 truncate">
							{titleOverride ?? entity.attributes.friendly_name}
						</div>
						{scheduleStatus ? (
							<div className="truncate text-[10px] font-medium uppercase tracking-wider text-zinc-500">
								{scheduleStatus}
							</div>
						) : null}
					</div>
				</div>
			</motion.div>

			{/* --- INSPECTOR --- */}
			<Dialog
				open={open}
				onOpenChange={(o) => {
					if (!o) {
						setTimeout(() => setView("controls"), 300);
						setLocalValue(null);
					}
					setOpen(o);
				}}
			>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="max-w-[400px] p-0 bg-[#1c1c1e]/90 border border-white/10 rounded-[36px] shadow-2xl overflow-hidden text-zinc-100"
				>
					<AnimatePresence mode="wait">
						{view === "controls" && (
							<motion.div
								key="controls"
								initial={{ opacity: 0, scale: 0.95 }}
								animate={{ opacity: 1, scale: 1 }}
								exit={{ opacity: 0, scale: 0.95 }}
								className="flex flex-col h-full overflow-y-auto"
							>
								{/* Controls Header */}
								<div className="pt-8 px-6 pb-2 text-center relative shrink-0">
									<div className="absolute top-4 right-4">
										<button
											onClick={() => {
												haptic.light();
												setView("settings");
											}}
											className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
										>
											<Settings className="w-5 h-5" />
										</button>
									</div>

									<div className="mx-auto w-24 h-24 rounded-full flex items-center justify-center bg-white/5 border border-white/10 shadow-2xl mb-6">
										<ModeIcon
											className={cn(
												"w-10 h-10 transition-colors",
												isActive ? config.text : "text-zinc-600",
											)}
										/>
									</div>

									<DialogTitle className="text-2xl font-semibold tracking-tight mb-1">
										{entity.attributes.friendly_name}
									</DialogTitle>

									{/* Status Row */}
									<div className="flex items-center justify-center gap-3 mt-2">
										{currentTemp != null && (
											<div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/5">
												<Thermometer className="w-3.5 h-3.5 text-zinc-400" />
												<span className="text-xs font-medium text-zinc-200">
													{currentTemp}°
												</span>
											</div>
										)}
										{humidity !== undefined && (
											<div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/5">
												<Droplets className="w-3.5 h-3.5 text-blue-400" />
												<span className="text-xs font-medium text-zinc-200">
													{humidity}%
												</span>
											</div>
										)}
										{hvacAction &&
											hvacAction !== "idle" &&
											hvacAction !== "off" && (
												<div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/5">
													<Activity
														className={cn("w-3.5 h-3.5", config.text)}
													/>
													<span
														className={cn(
															"text-xs font-medium capitalize",
															config.text,
														)}
													>
														{hvacAction}
													</span>
												</div>
											)}
									</div>
								</div>

								{/* Main Controls Section */}
								<div className="px-6 mt-6 space-y-8 pb-6 shrink-0">
									{/* Modes */}
									<div className="grid grid-cols-4 gap-2">
										{supportedModes.slice(0, 4).map((m) => {
											const mConfig = getModeConfig(m);
											const MIcon = mConfig.icon;
											const isActiveMode = hvacMode === m;
											return (
												<button
													key={m}
													onClick={() => handleModeChange(m)}
													className={cn(
														"flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all active:scale-95",
														isActiveMode
															? "bg-white text-black border-white shadow-lg"
															: "bg-white/5 border-white/5 text-zinc-500 hover:bg-white/10",
													)}
												>
													<MIcon className="w-5 h-5" />
													<span className="text-[10px] font-bold uppercase">
														{mConfig.label.split(" ")[0]}
													</span>
												</button>
											);
										})}
									</div>

									{isActive && (
										<div className="space-y-4">
											{isRangeMode ? (
												<div className="space-y-6">
													<div className="space-y-4">
														<div className="flex justify-between text-xs font-bold text-zinc-500 uppercase">
															<span>Range</span>
															<span className="text-white">
																{targetLow}° - {targetHigh}°
															</span>
														</div>
														<Slider
															value={[targetLow, targetHigh]}
															min={minTemp}
															max={maxTemp}
															step={step}
															minStepsBetweenThumbs={2}
															onValueChange={handleRangeChange}
															className="py-4"
														/>
													</div>
												</div>
											) : (
												<div className="space-y-6">
													<div className="flex justify-between text-xs font-bold text-zinc-500 uppercase">
														<span>Target</span>
														<span className="text-white">{targetTemp}°</span>
													</div>

													<Slider
														value={[targetTemp || minTemp]}
														min={minTemp}
														max={maxTemp}
														step={step}
														onValueChange={(vals) => handleTempChange(vals[0])}
														className="py-4"
													/>

													{/* Plus/Minus Buttons (AuroraNumberCard style) */}
													<div className="grid grid-cols-2 gap-3">
														<button
															onClick={() =>
																handleTempChange(
																	Math.max(
																		minTemp,
																		(targetTemp || minTemp) - step,
																	),
																)
															}
															className="h-12 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-300 border border-white/5 active:scale-95 transition-all"
														>
															<Minus className="w-5 h-5" />
														</button>
														<button
															onClick={() =>
																handleTempChange(
																	Math.min(
																		maxTemp,
																		(targetTemp || minTemp) + step,
																	),
																)
															}
															className="h-12 rounded-xl bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-zinc-300 border border-white/5 active:scale-95 transition-all"
														>
															<Plus className="w-5 h-5" />
														</button>
													</div>
												</div>
											)}
										</div>
									)}
								</div>
							</motion.div>
						)}

						{view === "settings" && (
							<motion.div
								key="settings"
								initial={{ opacity: 0, x: 20 }}
								animate={{ opacity: 1, x: 0 }}
								exit={{ opacity: 0, x: 20 }}
								className="flex flex-col h-full bg-zinc-950/50"
							>
								<div className="pt-6 px-6 pb-4 flex items-center gap-3 border-b border-white/5">
									<button
										onClick={() => {
											haptic.light();
											setView("controls");
										}}
										className="p-2 -ml-2 rounded-full hover:bg-white/5 text-zinc-400 hover:text-white transition-colors"
									>
										<ChevronLeft className="w-5 h-5" />
									</button>
									<h2 className="text-lg font-semibold">Options</h2>
								</div>

								<div className="flex-1 overflow-y-auto p-6 space-y-8">
									{/* Fan Modes */}
									{fanModes.length > 0 && (
										<div className="space-y-4">
											<div className="flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-widest">
												<Wind className="w-3.5 h-3.5" /> Fan Speed
											</div>
											<div className="grid grid-cols-3 gap-2">
												{fanModes.map((mode) => (
													<button
														key={mode}
														onClick={() => handleFanModeChange(mode)}
														className={cn(
															"px-3 py-3 rounded-xl text-xs font-semibold capitalize border transition-all",
															currentFanMode === mode
																? "bg-white text-black border-white"
																: "bg-white/5 border-white/5 text-zinc-400 hover:bg-white/10",
														)}
													>
														{mode}
													</button>
												))}
											</div>
										</div>
									)}

									{/* Presets */}
									{presetModes.length > 0 && (
										<div className="space-y-4">
											<div className="flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-widest">
												<Leaf className="w-3.5 h-3.5" /> Presets
											</div>
											<div className="flex flex-wrap gap-2">
												{presetModes.map((mode) => (
													<button
														key={mode}
														onClick={() => handlePresetChange(mode)}
														className={cn(
															"px-4 py-2 rounded-full text-xs font-semibold capitalize border transition-all flex items-center gap-2",
															currentPresetMode === mode
																? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
																: "bg-white/5 border-white/5 text-zinc-400 hover:bg-white/10",
														)}
													>
														{mode === "eco" && <Leaf className="w-3 h-3" />}
														{mode === "sleep" && <Moon className="w-3 h-3" />}
														{mode === "comfort" && <Sun className="w-3 h-3" />}
														{mode}
													</button>
												))}
											</div>
										</div>
									)}

									{/* Advanced */}
									<div className="space-y-3 pt-2 border-t border-white/5">
										<div className="flex items-center justify-between p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer">
											<span className="text-sm font-medium text-zinc-300">
												Child Lock
											</span>
											<Lock className="w-4 h-4 text-zinc-500" />
										</div>
										<div className="flex items-center justify-between p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer">
											<span className="text-sm font-medium text-zinc-300">
												Calibration
											</span>
											<span className="text-xs font-bold bg-white/10 px-2 py-1 rounded text-zinc-400">
												0.0°
											</span>
										</div>
									</div>
								</div>
							</motion.div>
						)}
					</AnimatePresence>
				</DialogContent>
			</Dialog>
		</>
	);
}
