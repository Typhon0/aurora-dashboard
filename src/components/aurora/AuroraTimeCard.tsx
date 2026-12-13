import { type EntityName, useEntity, useService } from "@hakit/core";
import {
	AlarmClock,
	Clock,
	Globe,
	Pause,
	Play,
	RotateCcw,
	Timer,
} from "lucide-react";
import { motion } from "motion/react";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";

interface AuroraTimeCardProps {
	entityId?: EntityName; // Optional: If provided, acts as a Timer/Countdown
	className?: string;
	titleOverride?: string;
}

// --- Haptics ---
const haptic = {
	light: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	medium: () => typeof navigator !== "undefined" && navigator.vibrate?.(20),
	success: () =>
		typeof navigator !== "undefined" && navigator.vibrate?.([10, 30, 10]),
};

// --- Time Utilities ---
const formatTime = (date: Date) => {
	return date.toLocaleTimeString("fr-FR", {
		hour: "2-digit",
		minute: "2-digit",
	});
};
const formatDate = (date: Date) => {
	return date.toLocaleDateString("fr-FR", {
		weekday: "short",
		day: "numeric",
		month: "long",
	});
};
const formatDuration = (seconds: number) => {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = Math.floor(seconds % 60);
	if (h > 0)
		return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
	return `${m}:${s.toString().padStart(2, "0")}`;
};

// --- Minimal Analog Clock Component ---
const AnalogClock = ({
	date,
	className,
	showSeconds = true,
}: {
	date: Date;
	className?: string;
	showSeconds?: boolean;
}) => {
	const hours = date.getHours();
	const minutes = date.getMinutes();
	const seconds = date.getSeconds();

	const hDeg = (hours % 12) * 30 + (minutes / 60) * 30;
	const mDeg = minutes * 6 + (seconds / 60) * 6;
	const sDeg = seconds * 6;

	return (
		<div
			className={cn(
				"relative rounded-full border border-white/10 bg-black/20 backdrop-blur-sm shadow-inner",
				className,
			)}
		>
			{/* Markers */}
			{Array.from({ length: 12 }, (_, i) => i).map((hourMark) => (
				<div
					key={`hour-${hourMark}`}
					className={cn(
						"absolute top-0 left-1/2 -translate-x-1/2 origin-bottom w-0.5",
						hourMark % 3 === 0 ? "h-2 bg-white/60" : "h-1 bg-white/20",
					)}
					style={{ height: "50%", transform: `rotate(${hourMark * 30}deg)` }}
				>
					<div
						className={cn(
							"w-full mt-1 rounded-full",
							hourMark % 3 === 0 ? "h-2" : "h-1",
						)}
					/>
				</div>
			))}

			{/* Hands */}
			<div className="absolute inset-0 flex items-center justify-center">
				{/* Hour */}
				<div
					style={{ transform: `rotate(${hDeg}deg)` }}
					className="absolute bottom-1/2 left-1/2 -translate-x-1/2 w-1.5 h-[25%] bg-white rounded-full origin-bottom transition-transform duration-300"
				/>
				{/* Minute */}
				<div
					style={{ transform: `rotate(${mDeg}deg)` }}
					className="absolute bottom-1/2 left-1/2 -translate-x-1/2 w-1 h-[38%] bg-white/80 rounded-full origin-bottom transition-transform duration-300"
				/>
				{/* Second */}
				{showSeconds && (
					<div
						style={{ transform: `rotate(${sDeg}deg)` }}
						className="absolute bottom-1/2 left-1/2 -translate-x-1/2 w-0.5 h-[45%] bg-orange-500 rounded-full origin-bottom transition-transform duration-150"
					>
						<div className="absolute bottom-[-8px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-orange-500 rounded-full" />
					</div>
				)}
				{/* Center */}
				<div className="absolute w-2 h-2 bg-white rounded-full border-2 border-zinc-900 z-10" />
			</div>
		</div>
	);
};

export const AuroraTimeCard: React.FC<AuroraTimeCardProps> = ({
	entityId,
	className,
	titleOverride,
}) => {
	// 1. Data Hooks (unconditional for React rules of hooks)
	const isTimerEntity = Boolean(entityId && entityId.startsWith("timer."));
	const timerEntity = useEntity(
		(isTimerEntity ? entityId : "__none__.timer") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const timer = isTimerEntity ? timerEntity : null;
	const service = useService("timer");

	// 2. State
	const [now, setNow] = useState(new Date());
	const [open, setOpen] = useState(false);

	// 3. Animation Loop
	useEffect(() => {
		const interval = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(interval);
	}, []);

	// 4. Logic
	const isTimerMode = !!timer;
	const friendlyName =
		titleOverride ||
		(isTimerMode ? timer?.attributes.friendly_name : "Local Time") ||
		"Clock";

	// Timer specific logic
	const timerState = timer?.state;
	const timerEndsAt = timer?.attributes.finishes_at;
	const timerDuration = timer?.attributes.duration; // "0:15:00"

	// Calculate remaining time
	const remaining = useMemo(() => {
		if (!isTimerMode || !timerEndsAt || timerState !== "active") return 0;
		const end = new Date(timerEndsAt).getTime();
		const current = now.getTime();
		return Math.max(0, (end - current) / 1000);
	}, [now, timerEndsAt, timerState, isTimerMode]);

	const progress = useMemo(() => {
		if (!isTimerMode || !timerDuration) return 0;
		// Parse duration string "HH:MM:SS"
		const parts = timerDuration.split(":").map(Number);
		const totalSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
		if (totalSeconds === 0) return 0;
		return (remaining / totalSeconds) * 100;
	}, [remaining, timerDuration, isTimerMode]);

	const displayTime = isTimerMode ? formatDuration(remaining) : formatTime(now);
	const displaySubtext = isTimerMode
		? timerState === "active"
			? "Running"
			: timerState === "paused"
				? "Paused"
				: "Idle"
		: formatDate(now);

	const activeColor = isTimerMode
		? timerState === "active"
			? "#f59e0b"
			: "#71717a" // Amber or Zinc
		: "#3b82f6"; // Blue

	// --- Actions ---
	const handleTimerAction = (
		action: "start" | "pause" | "cancel" | "finish",
	) => {
		if (!entityId) return;
		haptic.medium();
		if (action === "pause") service.pause({ target: entityId });
		if (action === "start") service.start({ target: entityId });
		if (action === "cancel") service.cancel({ target: entityId });
		if (action === "finish") service.finish({ target: entityId });
	};

	return (
		<>
			<motion.div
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
				{/* Inner Glow */}
				<div
					className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${activeColor}15 0%, transparent 70%)`,
					}}
				/>

				{/* --- LAYOUT --- */}
				<div className="relative z-10 w-full h-full flex flex-col p-5">
					{/* Header */}
					<div className="flex justify-between items-start mb-2 shrink-0">
						<div className="flex items-center gap-2.5">
							<div className="p-1.5 rounded-lg bg-white/5 ring-1 ring-white/5">
								{isTimerMode ? (
									<Timer
										className="w-4 h-4 transition-colors duration-300"
										style={{ color: activeColor }}
									/>
								) : (
									<Clock
										className="w-4 h-4 transition-colors duration-300"
										style={{ color: activeColor }}
									/>
								)}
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
							)}
						>
							{isTimerMode && (
								<div
									className={cn(
										"w-1.5 h-1.5 rounded-full",
										timerState === "active"
											? "animate-pulse bg-amber-500"
											: "bg-zinc-600",
									)}
								/>
							)}
							<span className="hidden @[280px]:block text-[10px] font-medium uppercase tracking-wider text-zinc-400">
								{isTimerMode
									? displaySubtext
									: now.toLocaleDateString("fr-FR", { weekday: "short" })}
							</span>
						</div>
					</div>

					{/* Content Container */}
					<div className="flex-1 flex flex-col @[280px]:flex-row items-center @[280px]:items-end @[280px]:justify-between gap-4">
						{/* Left: Digital Time */}
						<div className="flex flex-col items-center @[280px]:items-start mt-auto @[280px]:mt-0 @[280px]:mb-1">
							<span
								className={cn(
									"font-light tracking-tighter text-white drop-shadow-xl font-variant-numeric tabular-nums",
									"text-5xl @[280px]:text-6xl",
								)}
							>
								{displayTime}
							</span>
							<span className="text-sm font-medium text-zinc-500 mt-1 capitalize">
								{displaySubtext}
							</span>
						</div>

						{/* Right: Analog or Timer Visual */}
						<div className="w-full @[280px]:w-auto @[280px]:h-full flex items-center justify-center @[280px]:justify-end">
							{isTimerMode ? (
								// Circular Progress for Timer
								<div className="relative w-[140px] h-[6px] @[280px]:w-[80px] @[280px]:h-[80px] bg-white/10 rounded-full overflow-hidden @[280px]:bg-transparent @[280px]:rounded-none">
									{/* Linear on Small */}
									<motion.div
										className="absolute inset-y-0 left-0 bg-amber-500 @[280px]:hidden"
										animate={{ width: `${progress}%` }}
									/>
									{/* Circular on Large */}
									<svg className="hidden @[280px]:block w-full h-full -rotate-90">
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
											stroke="#f59e0b"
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
									{/* Play/Pause Overlay on Hover (Large only) */}
									{isTimerMode && (
										<div className="hidden @[280px]:flex absolute inset-0 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
											{timerState === "active" ? (
												<Pause className="fill-white" />
											) : (
												<Play className="fill-white" />
											)}
										</div>
									)}
								</div>
							) : (
								// Analog Clock for Time Mode
								<div className="hidden @[280px]:block w-[90px] h-[90px] mb-1">
									<AnalogClock date={now} className="w-full h-full" />
								</div>
							)}
						</div>
					</div>
				</div>
			</motion.div>

			{/* --- INSPECTOR MODAL --- */}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-[420px] p-0 bg-[#09090b] border border-white/10 rounded-[40px] shadow-2xl overflow-hidden">
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName}</DialogTitle>
					</DialogHeader>

					<div className="flex flex-col h-full text-zinc-100">
						{/* Header Section */}
						<div className="relative pt-10 pb-8 px-8 flex flex-col items-center border-b border-white/5 bg-white/[0.02]">
							<h2 className="text-4xl font-bold tracking-tight text-white mb-2 tabular-nums">
								{displayTime}
							</h2>
							<span className="text-zinc-400 font-medium uppercase tracking-wider text-xs">
								{displaySubtext}
							</span>

							{/* Visual Centerpiece */}
							<div className="mt-8 mb-4">
								{isTimerMode ? (
									<div className="relative w-48 h-48 flex items-center justify-center">
										<svg className="w-full h-full -rotate-90">
											<circle
												cx="96"
												cy="96"
												r="88"
												stroke="rgba(255,255,255,0.05)"
												strokeWidth="8"
												fill="none"
											/>
											<motion.circle
												cx="96"
												cy="96"
												r="88"
												stroke={activeColor}
												strokeWidth="8"
												fill="none"
												strokeDasharray={2 * Math.PI * 88}
												animate={{
													strokeDashoffset:
														2 * Math.PI * 88 * (1 - progress / 100),
												}}
												strokeLinecap="round"
												className="drop-shadow-[0_0_15px_rgba(245,158,11,0.3)]"
											/>
										</svg>
										<div className="absolute inset-0 flex items-center justify-center">
											{timerState === "active" ? (
												<Play className="w-12 h-12 text-white fill-white opacity-20" />
											) : (
												<Pause className="w-12 h-12 text-white fill-white opacity-20" />
											)}
										</div>
									</div>
								) : (
									<div className="w-48 h-48">
										<AnalogClock
											date={now}
											className="w-full h-full shadow-2xl"
										/>
									</div>
								)}
							</div>
						</div>

						{/* Content / Controls */}
						<div className="p-6 bg-black/20">
							{isTimerMode ? (
								<div className="flex items-center justify-between gap-4">
									<button
										onClick={() => handleTimerAction("cancel")}
										className="flex-1 py-4 rounded-2xl bg-zinc-800 text-zinc-400 font-medium hover:bg-zinc-700 hover:text-white transition-colors flex flex-col items-center gap-1"
									>
										<RotateCcw className="w-5 h-5" />
										<span className="text-xs uppercase">Reset</span>
									</button>

									<button
										onClick={() =>
											handleTimerAction(
												timerState === "active" ? "pause" : "start",
											)
										}
										className={cn(
											"flex-[2] py-4 rounded-2xl font-bold text-lg text-black transition-transform active:scale-95 flex items-center justify-center gap-2",
											timerState === "active"
												? "bg-amber-500 hover:bg-amber-400"
												: "bg-green-500 hover:bg-green-400",
										)}
									>
										{timerState === "active" ? (
											<>
												{" "}
												<Pause className="fill-black" /> Pause{" "}
											</>
										) : (
											<>
												{" "}
												<Play className="fill-black" /> Start{" "}
											</>
										)}
									</button>
								</div>
							) : (
								<div className="grid grid-cols-2 gap-3">
									<div className="p-4 rounded-2xl bg-white/5 border border-white/5 flex flex-col gap-2">
										<Globe className="w-5 h-5 text-blue-400" />
										<span className="text-xs text-zinc-500 uppercase tracking-wider">
											World Clock
										</span>
										<span className="text-sm font-medium">No other zones</span>
									</div>
									<div
										aria-disabled="true"
										className="p-4 rounded-2xl bg-white/5 border border-white/5 flex flex-col gap-2 opacity-50"
									>
										<AlarmClock className="w-5 h-5 text-orange-400" />
										<span className="text-xs text-zinc-500 uppercase tracking-wider">
											Next Alarm
										</span>
										<span className="text-sm font-medium text-zinc-400">
											Coming soon
										</span>
									</div>
								</div>
							)}

							{/* Bottom Nav */}
							<div className="flex justify-center mt-6">
								<div className="flex gap-1 p-1 rounded-full bg-white/5 border border-white/5">
									<button
										type="button"
										className="px-4 py-1.5 rounded-full bg-white/10 text-white text-xs font-medium"
									>
										Clock
									</button>
									<button
										type="button"
										disabled
										aria-disabled="true"
										title="Coming soon"
										className="px-4 py-1.5 rounded-full text-zinc-500 text-xs font-medium opacity-50 cursor-not-allowed"
									>
										Stopwatch (Soon)
									</button>
									<button
										type="button"
										disabled
										aria-disabled="true"
										title="Coming soon"
										className="px-4 py-1.5 rounded-full text-zinc-500 text-xs font-medium opacity-50 cursor-not-allowed"
									>
										Timer (Soon)
									</button>
								</div>
							</div>
						</div>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
