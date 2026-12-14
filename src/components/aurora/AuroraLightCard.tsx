import { type EntityName, useEntity, useService, useStore } from "@hakit/core";
import { hsvaToRgba, rgbaToHsva } from "@uiw/color-convert";
import Wheel from "@uiw/react-color-wheel";
import {
	Activity,
	ChevronLeft,
	Lightbulb,
	Power,
	Settings,
	Sun,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
	getLightCapabilities,
	type HAEntityLike,
} from "../../lib/lightCapabilities";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "../ui/dialog";

interface Props {
	entityId: EntityName;
	className?: string;
	titleOverride?: string;
	/** Lights of one fixture, toggled together: on when any of them is on. */
	groupEntityIds?: EntityName[];
}

// --- Haptics & Helpers ---
const hapticFeedback = (pattern: number | number[]) => {
	if (typeof navigator !== "undefined" && navigator.vibrate) {
		navigator.vibrate(pattern);
	}
};

// Approximate color from Kelvin for UI glow (2000K warm -> 6500K cool)
const getTempColor = (kelvinValue: number) => {
	const pct = Math.min(1, Math.max(0, (kelvinValue - 2000) / (6500 - 2000)));
	const r = Math.round(255 + (200 - 255) * pct);
	const g = Math.round(180 + (220 - 180) * pct);
	const b = Math.round(100 + (255 - 100) * pct);
	return `rgb(${r}, ${g}, ${b})`;
};

export const AuroraLightCard: React.FC<Props> = ({
	entityId,
	className,
	titleOverride,
	groupEntityIds,
}) => {
	const entity = useEntity(entityId);
	const light = useService("light");

	const groupIds =
		groupEntityIds && groupEntityIds.length > 0 ? groupEntityIds : undefined;

	// A primitive signature: the group is read without one hook per member, and
	// an unrelated entity update never repaints the card.
	const groupSignature = useStore((state) =>
		groupIds
			? groupIds
					.map((id) => `${id}:${String(state.entities[id]?.state ?? "")}`)
					.join("|")
			: "",
	);
	const groupOn = useMemo(() => {
		void groupSignature;
		if (!groupIds) return 0;
		const entities = useStore.getState().entities ?? {};
		return groupIds.filter((id) => entities[id]?.state === "on").length;
	}, [groupIds, groupSignature]);

	// State
	const [isOpen, setIsOpen] = useState(false);
	const [view, setView] = useState<"inspector" | "settings">("inspector");

	// Direct Control State
	const [isDragging, setIsDragging] = useState(false);
	const [localBrightness, setLocalBrightness] = useState<number | null>(null);
	const dragStartY = useRef<number>(0);
	const dragStartBrightness = useRef<number>(0);
	const currentDragBrightness = useRef<number>(0);
	const lastHapticValue = useRef<number>(0);

	// Entity Data
	const isOn = groupIds ? groupOn > 0 : entity.state === "on";
	const brightness =
		entity.state === "on" && entity.attributes.brightness
			? Math.round((entity.attributes.brightness / 255) * 100)
			: 0;

	// Display Brightness (Use local state while dragging)
	const displayBrightness =
		isDragging && localBrightness !== null ? localBrightness : brightness;

	const friendly = titleOverride || entity.attributes.friendly_name || "Light";

	// Capabilities
	const caps = getLightCapabilities(entity as unknown as HAEntityLike);
	const hasRGB = caps.hasColor;
	const hasColorTemp = caps.hasColorTemp;

	// Colors
	const rgbColor = entity.attributes.rgb_color as
		| [number, number, number]
		| undefined;

	const targets = useMemo(() => groupIds ?? [entityId], [groupIds, entityId]);

	const setTemperature = useCallback(
		async (kelvinValue: number) => {
			try {
				await Promise.all(
					targets.map((target) =>
						light.turnOn({
							target,
							serviceData: { color_temp_kelvin: Math.round(kelvinValue) },
						}),
					),
				);

				// Haptics
				if (Math.abs(kelvinValue - lastHapticValue.current) >= 150) {
					hapticFeedback(5);
					lastHapticValue.current = kelvinValue;
				}
			} catch (e) {
				toast.error("Failed to set temperature");
			}
		},
		[light, targets],
	);

	// Kelvin range, falling back cleanly when the integration sends no bounds
	const minKelvin = caps.minKelvin ?? 2000;
	const maxKelvin = caps.maxKelvin ?? 6500;
	const attrKelvin =
		typeof entity.attributes.color_temp_kelvin === "number"
			? Math.round(entity.attributes.color_temp_kelvin)
			: typeof entity.attributes.color_temp === "number" &&
					entity.attributes.color_temp > 0
				? Math.round(1_000_000 / entity.attributes.color_temp)
				: undefined;
	const currentKelvin = attrKelvin ?? Math.round((minKelvin + maxKelvin) / 2);

	// Current Color for UI
	const currentColor = useMemo(() => {
		if (rgbColor) return `rgb(${rgbColor.join(",")})`;
		if (attrKelvin) {
			return getTempColor(attrKelvin);
		}
		return "#FFD60A"; // Default Amber
	}, [rgbColor, attrKelvin]);

	// HSVA for Wheel
	const [hsva, setHsva] = useState({ h: 0, s: 0, v: 100, a: 1 });
	useEffect(() => {
		if (rgbColor) {
			setHsva(
				rgbaToHsva({ r: rgbColor[0], g: rgbColor[1], b: rgbColor[2], a: 1 }),
			);
		}
	}, [rgbColor]);

	// --- ACTIONS ---

	const toggle = useCallback(
		async (e?: React.MouseEvent | React.TouchEvent) => {
			e?.stopPropagation();
			hapticFeedback(10);
			try {
				await Promise.all(targets.map((target) => light.toggle({ target })));
			} catch (e: unknown) {
				toast.error("Failed to toggle light");
			}
		},
		[light, targets],
	);

	const setBrightnessLevel = useCallback(
		async (value: number) => {
			const clamped = Math.min(100, Math.max(0, value));
			const brightness255 = Math.round((clamped / 100) * 255);

			try {
				if (clamped === 0) {
					await Promise.all(targets.map((target) => light.turnOff({ target })));
				} else {
					await Promise.all(
						targets.map((target) =>
							light.turnOn({
								target,
								serviceData: { brightness: brightness255 },
							}),
						),
					);
				}

				// Removed haptic from here since it's handled in drag
			} catch (e) {
				console.error(e);
			}
		},
		[light, targets],
	);

	const setColor = useCallback(
		async (newHsva: typeof hsva) => {
			try {
				const rgba = hsvaToRgba(newHsva);
				await Promise.all(
					targets.map((target) =>
						light.turnOn({
							target,
							serviceData: { rgb_color: [rgba.r, rgba.g, rgba.b] },
						}),
					),
				);
				setHsva(newHsva);
			} catch (e) {
				toast.error("Failed to set color");
			}
		},
		[light, targets],
	);

	// --- GESTURES (Complex Interaction Resolver) ---
	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const isLongPress = useRef(false);
	const isPointerActive = useRef(false);
	const dragThresholdMet = useRef(false);

	const clearLongPress = () => {
		if (longPressTimer.current) {
			clearTimeout(longPressTimer.current);
			longPressTimer.current = null;
		}
	};

	const handlePointerDown = (e: React.PointerEvent) => {
		// Right/middle clicks belong to the context menu only.
		if (typeof e.button === "number" && e.button !== 0) return;

		isPointerActive.current = true;
		isLongPress.current = false;
		dragThresholdMet.current = false;

		longPressTimer.current = setTimeout(() => {
			if (!dragThresholdMet.current) {
				isLongPress.current = true;
				hapticFeedback(50);
				setIsOpen(true);
			}
		}, 500); // 500ms for long press
	};

	const handlePointerUp = (
		e: React.MouseEvent | React.TouchEvent | React.PointerEvent,
	) => {
		clearLongPress();

		const nonPrimary =
			"button" in e && typeof e.button === "number" && e.button !== 0;
		if (!isPointerActive.current || nonPrimary) {
			isPointerActive.current = false;
			return;
		}
		isPointerActive.current = false;

		if (isLongPress.current) return;
		if (dragThresholdMet.current) return;

		// It was a tap
		hapticFeedback(10);
		toggle();
	};

	const handlePointerCancel = () => {
		clearLongPress();
		isPointerActive.current = false;
	};

	const handleDragStart = (info: any) => {
		if (!isPointerActive.current || !isOn || groupIds) return;
		dragThresholdMet.current = true;
		if (longPressTimer.current) clearTimeout(longPressTimer.current);

		setIsDragging(true);
		dragStartY.current = info.point.y;
		dragStartBrightness.current = brightness;
		currentDragBrightness.current = brightness;
		setLocalBrightness(brightness);

		lastHapticValue.current = brightness;
		hapticFeedback(10);
	};

	const handleDrag = (info: any) => {
		if (!isDragging || !isOn) return;
		const deltaY = dragStartY.current - info.point.y;
		const deltaPercent = (deltaY / 200) * 100;
		const newBrightness = Math.min(
			100,
			Math.max(1, dragStartBrightness.current + deltaPercent),
		);

		// Update local state only
		currentDragBrightness.current = newBrightness;
		setLocalBrightness(newBrightness);

		// Haptics on threshold
		if (Math.abs(newBrightness - lastHapticValue.current) >= 5) {
			hapticFeedback(5);
			lastHapticValue.current = newBrightness;
		}
	};

	const handleDragEnd = () => {
		setIsDragging(false);
		setLocalBrightness(null);

		// Only success haptic if we actually dragged
		if (dragThresholdMet.current) {
			hapticFeedback([10, 30]);
			setBrightnessLevel(currentDragBrightness.current);
		}
	};

	// --- RENDER ---

	return (
		<>
			{/* TILE */}
			<motion.div
				whileTap={{ scale: 0.96 }}
				onPointerDown={handlePointerDown}
				onPointerUp={handlePointerUp}
				onPointerLeave={handlePointerCancel}
				onPointerCancel={handlePointerCancel}
				onPanStart={(_e, info) => handleDragStart(info)}
				onPan={(_e, info) => handleDrag(info)}
				onPanEnd={handleDragEnd}
				onContextMenu={(e) => {
					e.preventDefault();
					isPointerActive.current = false;
					clearLongPress();
					// Fallback for desktop right-click
					if (!isLongPress.current) {
						hapticFeedback(50);
						setIsOpen(true);
					}
				}}
				className={cn(
					"relative flex flex-col justify-between p-4 overflow-hidden select-none cursor-pointer touch-none",
					"rounded-[24px] bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"shadow-xl shadow-black/20 group h-full min-h-0",
					className,
				)}
			>
				{/* Active Gradient Background (Fill effect for brightness) */}
				<div className="absolute inset-0 pointer-events-none z-0">
					{/* Base dark fill */}
					<div className="absolute inset-0 bg-black/20" />

					{/* Brightness Fill (Vertical) */}
					{isOn && (
						<motion.div
							className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-white/10 to-white/5"
							initial={{ height: "0%" }}
							animate={{ height: `${displayBrightness}%` }}
							transition={{ type: "spring", stiffness: 300, damping: 30 }}
						/>
					)}

					{/* Ambient Glow */}
					{isOn && (
						<div
							className="absolute inset-0 opacity-40 transition-opacity duration-500"
							style={{
								background: `radial-gradient(circle at 50% 100%, ${currentColor}40, transparent 70%)`,
							}}
						/>
					)}
				</div>

				{/* Header */}
				<div className="relative z-10 flex justify-between items-start">
					<div
						className={cn(
							"w-10 h-10 rounded-2xl flex items-center justify-center border transition-all duration-300",
							isOn
								? "bg-white/20 border-white/20 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
								: "bg-white/5 border-white/10",
						)}
					>
						<Lightbulb
							className={cn(
								"w-5 h-5 transition-colors duration-300",
								isOn ? "text-white" : "text-zinc-500",
							)}
							fill={isOn ? "currentColor" : "none"}
						/>
					</div>
					{/* Drag Indicator / Brightness Value */}
					{isOn && (
						<div className="flex flex-col items-end">
							<span className="text-xl font-light text-white tracking-tight tabular-nums">
								{Math.round(displayBrightness)}%
							</span>
						</div>
					)}
				</div>

				{/* Footer */}
				<div className="relative z-10 mt-auto min-h-0 overflow-hidden">
					<div className="text-sm font-medium text-white/90 truncate">
						{friendly}
					</div>
					<div className="text-xs text-zinc-400 font-medium flex items-center gap-1">
						{isOn ? (
							<span className="text-emerald-400 flex items-center gap-1">
								Allumé <span className="w-1 h-1 rounded-full bg-emerald-400" />
							</span>
						) : (
							"Éteint"
						)}
					</div>
				</div>

				{/* Drag Hint Overlay */}
				{isOn && !isDragging && (
					<div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none">
						<div className="w-1 h-8 rounded-full bg-white/20" />
					</div>
				)}
			</motion.div>

			{/* INSPECTOR DIALOG */}
			<Dialog
				open={isOpen}
				onOpenChange={(o) => {
					setIsOpen(o);
					if (!o) setTimeout(() => setView("inspector"), 300);
				}}
			>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="bg-[#1c1c1e]/80 border-white/10 shadow-2xl sm:max-w-[400px] sm:rounded-[36px] p-0 overflow-hidden text-zinc-100"
				>
					<AnimatePresence mode="wait">
						{/* INSPECTOR VIEW */}
						{view === "inspector" && (
							<motion.div
								key="inspector"
								initial={{ opacity: 0, scale: 0.95 }}
								animate={{ opacity: 1, scale: 1 }}
								exit={{ opacity: 0, scale: 0.95 }}
								transition={{ duration: 0.2 }}
								className="flex flex-col h-full"
							>
								{/* Header */}
								<div className="pt-8 px-6 pb-2 text-center relative">
									<div className="absolute top-4 right-4">
										<button
											onClick={() => {
												hapticFeedback(10);
												setView("settings");
											}}
											className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
										>
											<Settings className="w-5 h-5" />
										</button>
									</div>

									<div
										className="mx-auto w-24 h-24 rounded-full flex items-center justify-center bg-white/5 border border-white/10 shadow-2xl mb-6 relative overflow-hidden transition-all duration-500"
										style={{
											boxShadow: isOn ? `0 0 60px ${currentColor}40` : "none",
											background: isOn
												? `radial-gradient(circle, ${currentColor}20 0%, transparent 70%)`
												: "rgba(255,255,255,0.05)",
										}}
									>
										<Lightbulb
											className={cn(
												"w-10 h-10 relative z-10 transition-colors duration-300",
												isOn ? "text-white" : "text-zinc-600",
											)}
											fill={isOn ? currentColor : "none"}
											style={{ color: isOn ? currentColor : undefined }}
										/>
									</div>

									<DialogTitle className="text-2xl font-semibold tracking-tight mb-1">
										{friendly}
									</DialogTitle>
									<DialogDescription className="text-zinc-500 font-medium">
										{isOn ? `${Math.round(brightness)}% Brightness` : "Off"}
									</DialogDescription>
								</div>

								{/* Controls */}
								<div className="px-6 pb-8 mt-6 space-y-8">
									{/* Power Toggle Big Button */}
									<button
										onClick={() => toggle()}
										className={cn(
											"w-full py-4 rounded-2xl font-semibold text-lg transition-all active:scale-95 flex items-center justify-center gap-2",
											isOn
												? "bg-white text-black shadow-[0_0_20px_rgba(255,255,255,0.3)]"
												: "bg-white/10 text-white hover:bg-white/15",
										)}
									>
										<Power className="w-5 h-5" />
										{isOn ? "Turn Off" : "Turn On"}
									</button>

									{/* Sliders Container */}
									{isOn && (
										<div className="space-y-6">
											{/* Brightness */}
											<div className="space-y-3">
												<div className="flex justify-between text-xs font-medium text-zinc-500 uppercase tracking-wider">
													<span>Brightness</span>
													<span>{Math.round(brightness)}%</span>
												</div>
												<div className="relative h-12 rounded-full bg-white/5 overflow-hidden">
													<div
														className="absolute inset-y-0 left-0 bg-white/20"
														style={{ width: `${brightness}%` }}
													/>
													<input
														type="range"
														min="0"
														max="100"
														value={brightness}
														onChange={(e) =>
															setBrightnessLevel(Number(e.target.value))
														}
														className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
													/>
													<div className="absolute inset-0 pointer-events-none flex items-center px-4">
														<Sun className="w-5 h-5 text-white/50" />
													</div>
												</div>
											</div>

											{/* Color / Temp */}
											{(hasRGB || hasColorTemp) && (
												<div className="space-y-3">
													<div className="flex justify-between text-xs font-medium text-zinc-500 uppercase tracking-wider">
														<span>{hasRGB ? "Color" : "Temperature"}</span>
														{!hasRGB && hasColorTemp && (
															<span>{currentKelvin}K</span>
														)}
													</div>

													{hasRGB ? (
														<div className="flex justify-center p-4 bg-white/5 rounded-3xl">
															<Wheel
																color={hsva}
																onChange={(color) => setColor(color.hsva)}
																width={200}
																height={200}
															/>
														</div>
													) : (
														/* Temperature Slider (Kelvin) */
														<div
															className="relative h-12 rounded-full overflow-hidden ring-1 ring-white/10"
															style={{
																background:
																	"linear-gradient(to right, #ffaa55 0%, #ffeebb 50%, #b4dbfd 100%)",
															}}
														>
															{/* Thumb Indicator */}
															<div
																className="absolute top-1 bottom-1 w-2 bg-white rounded-full shadow-[0_0_10px_rgba(0,0,0,0.5)] pointer-events-none transition-all duration-75"
																style={{
																	left: `${((currentKelvin - minKelvin) / Math.max(1, maxKelvin - minKelvin)) * 100}%`,
																	transform: "translateX(-50%)",
																}}
															/>

															<input
																type="range"
																min={minKelvin}
																max={maxKelvin}
																step={50}
																value={currentKelvin}
																onChange={(e) =>
																	setTemperature(Number(e.target.value))
																}
																className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
															/>

															<div className="absolute inset-0 pointer-events-none flex justify-between items-center px-4 opacity-50 mix-blend-overlay">
																<span className="text-[10px] font-bold text-orange-900">
																	WARM
																</span>
																<span className="text-[10px] font-bold text-blue-900">
																	COOL
																</span>
															</div>
														</div>
													)}
												</div>
											)}
										</div>
									)}
								</div>
							</motion.div>
						)}

						{/* SETTINGS VIEW */}
						{view === "settings" && (
							<motion.div
								key="settings"
								initial={{ opacity: 0, x: 20 }}
								animate={{ opacity: 1, x: 0 }}
								exit={{ opacity: 0, x: 20 }}
								transition={{ duration: 0.2 }}
								className="flex flex-col h-full bg-zinc-950/50"
							>
								<div className="pt-6 px-6 pb-4 flex items-center gap-3 border-b border-white/5">
									<button
										onClick={() => {
											hapticFeedback(10);
											setView("inspector");
										}}
										className="p-2 -ml-2 rounded-full hover:bg-white/5 text-zinc-400 hover:text-white"
									>
										<ChevronLeft className="w-5 h-5" />
									</button>
									<h2 className="text-lg font-semibold">Settings</h2>
								</div>

								<div className="p-6 space-y-6 overflow-y-auto">
									<div className="space-y-3">
										<label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">
											General
										</label>
										<div className="bg-white/5 rounded-2xl overflow-hidden border border-white/5 divide-y divide-white/5">
											<div className="p-4 flex justify-between items-center">
												<span className="text-sm font-medium">Name</span>
												<span className="text-sm text-zinc-400">
													{friendly}
												</span>
											</div>
										</div>
									</div>

									<div className="space-y-3">
										<div className="flex items-center justify-between">
											<label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">
												Behavior
											</label>
											<span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-zinc-400 border border-white/10">
												Coming soon
											</span>
										</div>
										<div
											aria-disabled="true"
											className="bg-white/5 rounded-2xl overflow-hidden border border-white/5 divide-y divide-white/5 opacity-50 pointer-events-none select-none"
										>
											<div className="p-4 flex justify-between items-center">
												<span className="text-sm font-medium">
													Adaptive Lighting
												</span>
												<div className="w-10 h-6 rounded-full bg-zinc-700 p-1 flex justify-start">
													<div className="w-4 h-4 rounded-full bg-white shadow-sm" />
												</div>
											</div>
											<div className="p-4 flex justify-between items-center">
												<span className="text-sm font-medium">
													Default Brightness
												</span>
												<span className="text-sm text-zinc-400">—</span>
											</div>
										</div>
									</div>

									<div
										aria-disabled="true"
										className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex gap-3 items-start opacity-60"
									>
										<Activity className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
										<div className="space-y-1">
											<p className="text-sm font-medium text-blue-100">
												Energy Monitoring • Coming soon
											</p>
											<p className="text-xs text-blue-200/60 leading-relaxed">
												Link an energy sensor to track daily consumption.
											</p>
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
};
