import { type EntityName, useEntity, useService } from "@hakit/core";
import {
	Bell,
	ChefHat,
	Coffee,
	Egg,
	Pause,
	Play,
	RotateCcw,
	Settings,
	Timer,
	Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { labelFor } from "../../lib/stateLabels";
import { cn } from "../../lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";

// --- Types ---
interface AuroraTimerCardProps {
	entityId: EntityName;
	className?: string;
	titleOverride?: string;
	/** Script that starts the boost when the timer is idle. */
	startScriptEntityId?: EntityName;
	/** Wording for the idle face, e.g. `En attente`. */
	idleLabel?: string;
	/** Local hours during which the timer belongs to its automation. */
	lockedHours?: [number, number];
}

/**
 * Whether the current local hour sits inside a `[from, to)` window. A window
 * that wraps midnight (`[22, 6)`) is read the other way round.
 */
export function isWithinHours(
	now: number,
	[from, to]: readonly [number, number],
): boolean {
	const hour = new Date(now).getHours();
	if (from === to) return false;
	if (from < to) return hour >= from && hour < to;
	return hour >= from || hour < to;
}

// --- Haptics ---
const haptic = {
	tick: () => typeof navigator !== "undefined" && navigator.vibrate?.(5),
	click: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	medium: () => typeof navigator !== "undefined" && navigator.vibrate?.(20),
	success: () =>
		typeof navigator !== "undefined" && navigator.vibrate?.([10, 30, 10]),
};

// --- Utilities ---
const formatDuration = (ms: number) => {
	if (ms < 0) ms = 0;
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours > 0) {
		return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds
			.toString()
			.padStart(2, "0")}`;
	}
	return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

// --- Presets ---
const PRESETS = [
	{ id: "egg", label: "Soft Egg", duration: 360000, icon: Egg },
	{ id: "tea", label: "Tea", duration: 180000, icon: Coffee },
	{ id: "pasta", label: "Pasta", duration: 600000, icon: ChefHat },
	{ id: "nap", label: "Power Nap", duration: 1200000, icon: Zap },
];

export const AuroraTimerCard: React.FC<AuroraTimerCardProps> = ({
	entityId,
	className,
	titleOverride,
	startScriptEntityId,
	idleLabel,
	lockedHours,
}) => {
	// 1. Entity & Service
	const entity = useEntity(entityId);
	const service = useService("timer");
	const scripts = useService("script");

	// 2. State
	const [isOpen, setIsOpen] = useState(false);
	const [showSettings, setShowSettings] = useState(false);
	const [localRemaining, setLocalRemaining] = useState<number>(0);
	const [setupDuration, setSetupDuration] = useState<number>(0);
	const [isDragging, setIsDragging] = useState(false);

	const dialRef = useRef<HTMLDivElement>(null);
	const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pressFired = useRef(false);

	const isLocked = lockedHours ? isWithinHours(Date.now(), lockedHours) : false;
	const lockedLabel = lockedHours
		? `En cours (${lockedHours[0]}h-${lockedHours[1]}h)`
		: "";
	const statusLabel = isLocked
		? lockedLabel
		: entity.state === "idle"
			? (idleLabel ?? "Prêt")
			: entity.state === "active"
				? "En cours"
				: "En pause";

	const cancelTimer = useCallback(async () => {
		try {
			await service.cancel({ target: entityId });
			toast.success("Minuteur annulé");
		} catch {
			toast.error("Minuteur non annulé");
		}
	}, [service, entityId]);

	// A long press on a running timer cancels it; on an idle one it opens the
	// inspector, which a tap already does when no start script is attached.
	const pointerActive = useRef(false);

	const clearPress = () => {
		pointerActive.current = false;
		if (!pressTimer.current) return;
		clearTimeout(pressTimer.current);
		pressTimer.current = null;
	};

	const handlePointerDown = (e: React.PointerEvent) => {
		// Right/middle clicks only open the inspector: never arm a cancel.
		if (typeof e.button === "number" && e.button !== 0) return;
		pointerActive.current = true;
		pressFired.current = false;
		if (entity.state === "idle" || pressTimer.current) return;
		pressTimer.current = setTimeout(() => {
			pressTimer.current = null;
			pressFired.current = true;
			haptic.medium();
			void cancelTimer();
		}, 500);
	};

	const handlePointerUp = (e: React.PointerEvent) => {
		if (
			!pointerActive.current ||
			(typeof e.button === "number" && e.button !== 0)
		) {
			pointerActive.current = false;
			clearPress();
			return;
		}
		pointerActive.current = false;
		// The tap action is the tile's `onClick`, which only the primary button
		// fires; releasing ends the press either way.
		clearPress();
	};

	useEffect(
		() => () => {
			if (pressTimer.current) clearTimeout(pressTimer.current);
		},
		[],
	);

	// 3. Logic & Sync
	// Helper to parse "HH:MM:SS" or "MM:SS"
	const parseDurationString = useCallback((str: string) => {
		if (!str) return 0;
		const parts = str.split(":").map(Number);
		if (parts.length === 3)
			return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
		if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
		return 0;
	}, []);

	const totalDuration = useMemo(() => {
		return parseDurationString(entity.attributes.duration || "0:10:00");
	}, [entity.attributes.duration, parseDurationString]);

	useEffect(() => {
		const update = () => {
			if (entity.state === "active" && entity.attributes.finishes_at) {
				const end = new Date(entity.attributes.finishes_at).getTime();
				setLocalRemaining(Math.max(0, end - Date.now()));
			} else if (entity.state === "paused" && entity.attributes.remaining) {
				setLocalRemaining(parseDurationString(entity.attributes.remaining));
			} else {
				setLocalRemaining(0);
			}
		};

		update();
		const interval = setInterval(update, 1000);
		return () => clearInterval(interval);
	}, [
		entity.state,
		entity.attributes.finishes_at,
		entity.attributes.remaining,
		parseDurationString,
	]);

	// Progress 0-100
	const progress = useMemo(() => {
		if (entity.state === "idle") {
			// Mapping setup: 60m max for visual feedback
			return Math.min(100, (setupDuration / 3600000) * 100);
		}
		if (totalDuration === 0) return 0;
		return Math.min(100, Math.max(0, (localRemaining / totalDuration) * 100));
	}, [localRemaining, totalDuration, setupDuration, entity.state]);

	const activeColor = entity.state === "active" ? "#f59e0b" : "#71717a";

	// 4. Dial Interaction
	const handleDial = useCallback((e: React.PointerEvent) => {
		if (!dialRef.current) return;
		const rect = dialRef.current.getBoundingClientRect();
		const x = e.clientX - (rect.left + rect.width / 2);
		const y = e.clientY - (rect.top + rect.height / 2);
		let angle = Math.atan2(y, x) * (180 / Math.PI) + 90;
		if (angle < 0) angle += 360;

		// Map to 60 min max
		let ms = (angle / 360) * 3600000;
		// Snap to 30s
		ms = Math.round(ms / 30000) * 30000;
		if (ms === 0) ms = 30000;
		setSetupDuration(ms);
	}, []);

	const onPointerDown = (e: React.PointerEvent) => {
		if (typeof e.button === "number" && e.button !== 0) return;
		if (entity.state !== "idle") return;
		setIsDragging(true);
		(e.target as Element).setPointerCapture(e.pointerId);
		handleDial(e);
		haptic.tick();
	};

	const onPointerMove = (e: React.PointerEvent) => {
		if (!isDragging) return;
		handleDial(e);
	};

	const onPointerUp = (e: React.PointerEvent) => {
		if (!isDragging) return;
		setIsDragging(false);
		const el = e.target as Element;
		if (el.hasPointerCapture?.(e.pointerId)) {
			el.releasePointerCapture(e.pointerId);
		}
		haptic.click();
	};

	const handleStart = (ms: number) => {
		const totalSeconds = Math.max(0, Math.floor(ms / 1000));
		const hours = Math.floor(totalSeconds / 3600);
		const minutes = Math.floor((totalSeconds % 3600) / 60);
		const seconds = totalSeconds % 60;
		service.start({
			target: entityId,
			serviceData: { duration: { hours, minutes, seconds } },
		});
		haptic.success();
		setSetupDuration(0);
	};

	return (
		<>
			<motion.div
				whileHover={{ scale: 1.02 }}
				whileTap={{ scale: 0.96 }}
				onPointerDown={handlePointerDown}
				onPointerUp={handlePointerUp}
				onPointerLeave={clearPress}
				onPointerCancel={clearPress}
				onContextMenu={(e) => {
					e.preventDefault();
					pointerActive.current = false;
					clearPress();
					setIsOpen(true);
				}}
				onClick={() => {
					if (pressFired.current) {
						pressFired.current = false;
						return;
					}
					if (isLocked && lockedHours) {
						toast.info(`Plage ${lockedHours[0]}h-${lockedHours[1]}h`);
						return;
					}
					haptic.click();
					if (entity.state === "idle" && startScriptEntityId) {
						void scripts
							.turnOn({ target: startScriptEntityId })
							.catch(() => toast.error("Démarrage refusé"));
						return;
					}
					setIsOpen(true);
				}}
				className={cn(
					"group @container relative h-full min-h-0 w-full select-none cursor-pointer overflow-hidden p-4",
					"rounded-[24px]",
					"bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"transition-all duration-500",
					className,
				)}
			>
				{/* Active Glow */}
				<div
					className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${activeColor}20 0%, transparent 70%)`,
					}}
				/>

				{/* --- CARD LAYOUT --- */}
				<div className="relative z-10 w-full h-full min-h-0 overflow-hidden flex flex-col">
					{/* Header */}
					<div className="flex justify-between items-start mb-2 shrink-0">
						<div className="flex min-w-0 flex-1 items-center gap-2.5">
							<div
								className={cn(
									"p-1.5 rounded-lg bg-white/5 ring-1 ring-white/5 transition-colors duration-300",
									entity.state === "active" &&
										"bg-amber-500/10 ring-amber-500/20 text-amber-500",
								)}
							>
								<Timer className="w-4 h-4" />
							</div>
							<span className="text-sm font-medium text-zinc-400 group-hover:text-zinc-200 transition-colors min-w-0 truncate">
								{titleOverride || entity.attributes.friendly_name}
							</span>
						</div>

						{/* Status Pill */}
						<div
							className={cn(
								"flex items-center gap-1.5 transition-colors",
								"@[280px]:px-2 @[280px]:py-0.5 @[280px]:rounded-full @[280px]:bg-white/5 @[280px]:border @[280px]:border-white/5",
							)}
						>
							<div
								className={cn(
									"w-1.5 h-1.5 rounded-full",
									entity.state === "active"
										? "animate-pulse bg-amber-500"
										: "bg-zinc-600",
								)}
							/>
							<span className="hidden @[280px]:block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
								{labelFor({
									entity_id: entityId,
									state: entity.state,
									attributes: entity.attributes as Record<string, unknown>,
								})}
							</span>
						</div>
					</div>

					{/* Content */}
					<div className="flex-1 flex flex-col @[280px]:flex-row items-center @[280px]:items-end @[280px]:justify-between gap-4">
						{/* Left: Time */}
						<div className="flex flex-col items-center @[280px]:items-start mt-auto @[280px]:mt-0 @[280px]:mb-1">
							<span
								className={cn(
									"font-light tracking-tighter text-white drop-shadow-xl font-variant-numeric tabular-nums",
									"text-3xl @[280px]:text-4xl",
								)}
							>
								{formatDuration(localRemaining)}
							</span>
							<span className="text-sm font-medium text-zinc-500 mt-1 capitalize">
								{statusLabel}
							</span>
						</div>

						{/* Right: Visual Progress */}
						<div className="w-full @[280px]:w-auto @[280px]:h-full flex items-center justify-center @[280px]:justify-end">
							<div className="relative w-[140px] h-[6px] @[280px]:w-[80px] @[280px]:h-[80px] bg-white/10 rounded-full overflow-hidden @[280px]:bg-transparent @[280px]:rounded-none">
								{/* Linear (Small) */}
								<motion.div
									className="absolute inset-y-0 left-0 bg-amber-500 @[280px]:hidden"
									animate={{ width: `${progress}%` }}
								/>
								{/* Circular (Large) */}
								<div className="hidden @[280px]:block relative w-full h-full">
									<svg className="w-full h-full -rotate-90">
										<circle
											cx="40"
											cy="40"
											r="36"
											stroke="rgba(255,255,255,0.1)"
											strokeWidth="6"
											fill="none"
										/>
										<motion.circle
											cx="40"
											cy="40"
											r="36"
											stroke={activeColor}
											strokeWidth="6"
											fill="none"
											strokeDasharray={2 * Math.PI * 36}
											animate={{
												strokeDashoffset:
													2 * Math.PI * 36 * (1 - progress / 100),
											}}
											strokeLinecap="round"
										/>
									</svg>
								</div>
							</div>
						</div>
					</div>
				</div>
			</motion.div>

			{/* --- INSPECTOR MODAL --- */}
			<Dialog open={isOpen} onOpenChange={setIsOpen}>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="max-w-[420px] p-0 bg-[#09090b] border border-white/10 rounded-[40px] shadow-2xl overflow-hidden"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{titleOverride || "Timer"}</DialogTitle>
					</DialogHeader>

					<AnimatePresence mode="wait">
						{showSettings ? (
							<motion.div
								key="settings"
								initial={{ opacity: 0, x: 20 }}
								animate={{ opacity: 1, x: 0 }}
								exit={{ opacity: 0, x: 20 }}
								className="h-[500px] flex flex-col p-6 text-white"
							>
								<div
									className="flex items-center gap-2 mb-6 text-zinc-400 hover:text-white cursor-pointer"
									onClick={() => setShowSettings(false)}
								>
									<RotateCcw className="w-4 h-4" />
									<span className="text-sm font-medium">Back</span>
								</div>
								<h2 className="text-2xl font-bold mb-6">Timer Settings</h2>

								<div className="space-y-4">
									<div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5">
										<div className="flex items-center gap-3">
											<Bell className="w-5 h-5 text-zinc-400" />
											<div className="flex flex-col">
												<span className="text-sm font-medium">Sound</span>
												<span className="text-xs text-zinc-500">
													Play chime when done
												</span>
											</div>
										</div>
										{/* Mock Switch */}
										<div className="w-10 h-6 bg-green-500 rounded-full relative">
											<div className="absolute right-1 top-1 w-4 h-4 bg-white rounded-full" />
										</div>
									</div>
								</div>
							</motion.div>
						) : (
							<motion.div
								key="main"
								initial={{ opacity: 0, x: -20 }}
								animate={{ opacity: 1, x: 0 }}
								exit={{ opacity: 0, x: -20 }}
								className="flex flex-col h-full text-zinc-100"
							>
								{/* Header Area with Dial */}
								<div className="relative pt-10 pb-8 flex flex-col items-center border-b border-white/5 bg-white/[0.02]">
									<button
										onClick={() => setShowSettings(true)}
										className="absolute top-6 right-6 p-2 rounded-full hover:bg-white/5 transition-colors text-zinc-500 hover:text-zinc-300"
									>
										<Settings className="w-5 h-5" />
									</button>

									{/* Main Time Display */}
									<span
										className={cn(
											"text-6xl font-bold tracking-tighter tabular-nums mb-2",
											entity.state === "active" || setupDuration > 0
												? "text-white"
												: "text-zinc-500",
										)}
									>
										{entity.state === "idle"
											? setupDuration > 0
												? formatDuration(setupDuration)
												: "00:00"
											: formatDuration(localRemaining)}
									</span>
									<span className="text-xs font-bold uppercase tracking-widest text-zinc-500 mb-8">
										{entity.state === "idle"
											? setupDuration > 0
												? "Set Duration"
												: "Touch Dial to Set"
											: entity.state}
									</span>

									{/* Interactive Dial */}
									<div
										ref={dialRef}
										className={cn(
											"relative w-64 h-64 flex items-center justify-center select-none touch-none rounded-full",
											entity.state === "idle"
												? "cursor-grab active:cursor-grabbing"
												: "pointer-events-none",
										)}
										onPointerDown={onPointerDown}
										onPointerMove={onPointerMove}
										onPointerUp={onPointerUp}
										onPointerLeave={onPointerUp}
									>
										{/* Background Track */}
										<div className="absolute inset-0 rounded-full border-[12px] border-zinc-900 shadow-[inset_0_4px_10px_rgba(0,0,0,0.5)]" />

										{/* Ticks */}
										{Array.from({ length: 60 }, (_, i) => i).map((secTick) => (
											<div
												key={`tick-${secTick}`}
												className={cn(
													"absolute top-0 left-1/2 -translate-x-1/2 w-0.5 origin-bottom",
													secTick % 5 === 0
														? "h-3 bg-white/20"
														: "h-1.5 bg-white/5",
												)}
												style={{
													height: "50%",
													transform: `rotate(${secTick * 6}deg)`,
												}}
											>
												<div
													className={cn(
														"w-full mt-2 rounded-full",
														secTick % 5 === 0 ? "h-3" : "h-1.5",
													)}
												/>
											</div>
										))}

										{/* Progress Arc */}
										<svg className="absolute inset-0 w-full h-full -rotate-90">
											<circle
												cx="50%"
												cy="50%"
												r="calc(50% - 6px)"
												fill="none"
												stroke={activeColor}
												strokeWidth="12"
												strokeLinecap="round"
												strokeDasharray="100 100"
												pathLength={100}
												strokeDashoffset={100 - progress}
												className={cn(
													"transition-all",
													entity.state === "idle" && setupDuration === 0
														? "opacity-0"
														: "opacity-100",
													entity.state !== "idle" &&
														"duration-1000 ease-linear",
												)}
												style={{
													filter: `drop-shadow(0 0 10px ${activeColor}60)`,
												}}
											/>
										</svg>

										{/* Knob for Setting */}
										{entity.state === "idle" && setupDuration > 0 && (
											<div
												className="absolute w-full h-full pointer-events-none"
												style={{
													transform: `rotate(${(setupDuration / 3600000) * 360}deg)`,
												}}
											>
												<div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-[2px] w-6 h-6 rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.5)] ring-4 ring-zinc-900" />
											</div>
										)}
									</div>
								</div>

								{/* Controls Section */}
								<div className="p-6 bg-black/20 flex-1 flex flex-col justify-end">
									{entity.state === "idle" ? (
										<div className="space-y-6">
											{/* Presets */}
											<div className="grid grid-cols-4 gap-3">
												{PRESETS.map((p) => (
													<button
														key={p.id}
														onClick={() => handleStart(p.duration)}
														className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-white/5 hover:bg-white/10 active:scale-95 transition-all border border-white/5"
													>
														<p.icon className="w-5 h-5 text-zinc-400" />
														<span className="text-[10px] font-bold text-zinc-500 uppercase">
															{p.label}
														</span>
													</button>
												))}
											</div>

											{/* Start Button */}
											<button
												onClick={() => handleStart(setupDuration || 600000)}
												className="w-full py-4 rounded-2xl bg-white text-black font-bold text-lg hover:bg-zinc-200 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(255,255,255,0.1)]"
											>
												<Play className="w-5 h-5 fill-current" />
												Start{" "}
												{setupDuration > 0 && formatDuration(setupDuration)}
											</button>
										</div>
									) : (
										<div className="flex items-center justify-between gap-4">
											<button
												onClick={() => {
													service.cancel({ target: entityId });
													haptic.medium();
												}}
												className="flex-1 py-4 rounded-2xl bg-zinc-800 text-zinc-400 font-medium hover:bg-zinc-700 hover:text-white transition-colors flex flex-col items-center gap-1"
											>
												<RotateCcw className="w-5 h-5" />
												<span className="text-xs uppercase">Cancel</span>
											</button>

											<button
												onClick={() => {
													if (entity.state === "active")
														service.pause({ target: entityId });
													else service.start({ target: entityId });
													haptic.medium();
												}}
												className={cn(
													"flex-[2] py-4 rounded-2xl font-bold text-lg text-black transition-transform active:scale-95 flex items-center justify-center gap-2 shadow-lg",
													entity.state === "active"
														? "bg-amber-500 hover:bg-amber-400 shadow-amber-900/20"
														: "bg-green-500 hover:bg-green-400 shadow-green-900/20",
												)}
											>
												{entity.state === "active" ? (
													<>
														{" "}
														<Pause className="fill-black" /> Pause{" "}
													</>
												) : (
													<>
														{" "}
														<Play className="fill-black" /> Resume{" "}
													</>
												)}
											</button>
										</div>
									)}
								</div>
							</motion.div>
						)}
					</AnimatePresence>
				</DialogContent>
			</Dialog>
		</>
	);
};
