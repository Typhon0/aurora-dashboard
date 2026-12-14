import { type EntityName, useEntity, useService } from "@hakit/core";
import {
	Activity,
	ArrowDown,
	ArrowUp,
	Blinds,
	ChevronDown,
	ChevronUp,
	GripHorizontal,
	Layers,
	Settings,
	Square,
	Sun,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useCallback, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Slider } from "../ui/slider";
import { Switch } from "../ui/switch";

interface AuroraCoverCardProps {
	entityId: EntityName;
	className?: string;
	titleOverride?: string;
}

// --- Haptics ---
const haptic = {
	light: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	selection: () => typeof navigator !== "undefined" && navigator.vibrate?.(15),
	success: () =>
		typeof navigator !== "undefined" && navigator.vibrate?.([10, 30, 10]),
};

// --- Minimalist Shutter Component ---
const ShutterVisual = ({
	closure,
	className,
}: {
	closure: number; // 0 = Open, 100 = Closed
	className?: string;
}) => {
	return (
		<div
			className={cn(
				"absolute inset-0 z-0 pointer-events-none overflow-hidden rounded-[inherit]",
				className,
			)}
		>
			{/* 1. The "Window" Background (Visible when Open/Low Closure) */}
			<div className="absolute inset-0 bg-gradient-to-b from-blue-400/10 via-white/5 to-transparent opacity-60" />

			{/* 2. The Shutter (Foreground) - Extends from TOP based on closure % */}
			<motion.div
				className="absolute inset-x-0 top-0 bg-[#1c1c1e] shadow-[0_10px_40px_-10px_rgba(0,0,0,0.8)] border-b border-white/10"
				initial={false}
				animate={{ height: `${closure}%` }}
				transition={{ type: "spring", stiffness: 45, damping: 15 }}
			>
				{/* Apple-style Slat lines (Subtle horizontal grooves) */}
				<div
					className="absolute inset-0 opacity-10"
					style={{
						backgroundImage:
							"linear-gradient(to bottom, transparent 90%, rgba(0,0,0,0.8) 90%, rgba(255,255,255,0.05) 100%)",
						backgroundSize: "100% 24px",
					}}
				/>

				{/* Handle Pill at Bottom */}
				<div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-12 h-1.5 bg-white/20 rounded-full backdrop-blur-md shadow-sm" />
			</motion.div>
		</div>
	);
};

export const AuroraCoverCard: React.FC<AuroraCoverCardProps> = ({
	entityId,
	className,
	titleOverride,
}) => {
	// 1. Data Hooks (unconditional for React rules of hooks)
	const rawEntity = useEntity((entityId || "__none__.cover") as EntityName, {
		returnNullIfNotFound: true,
	});
	const cover = useService("cover");

	// 2. State
	const [open, setOpen] = useState(false);
	const [showSettings, setShowSettings] = useState(false);
	const [localClosure, setLocalClosure] = useState<number | null>(null);
	const [isDragging, setIsDragging] = useState(false);

	// Drag Logic Refs
	const startDragY = useRef(0);
	const startDragClosure = useRef(0);
	const updateTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

	// 3. Interaction Handlers
	const commitClosure = useCallback(
		(closureVal: number) => {
			if (!entityId) return;
			const clampedClosure = Math.min(100, Math.max(0, Math.round(closureVal)));
			const targetHaPos = 100 - clampedClosure;

			if (updateTimeout.current) clearTimeout(updateTimeout.current);
			updateTimeout.current = setTimeout(() => {
				cover.setCoverPosition({
					target: entityId,
					serviceData: { position: targetHaPos },
				});
			}, 500);
		},
		[cover, entityId],
	);

	const isPointerDown = useRef(false);

	if (!entityId) return null;

	const entity = rawEntity ?? {
		state: "closed",
		attributes: {
			friendly_name: titleOverride || "Living Blinds",
			current_position: 0,
			device_class: "blind",
			supported_features: 15,
		},
	};

	// Logic: Invert HA Standard
	const haPosition = (entity.attributes.current_position as number) ?? 0;
	const currentClosure = 100 - haPosition;

	// Derived Values
	const displayClosure = localClosure ?? currentClosure;
	const friendlyName =
		titleOverride || entity.attributes.friendly_name || "Cover";
	const state = entity.state;
	const isMoving = state === "opening" || state === "closing";
	const isFullyClosed = displayClosure >= 99;
	const isFullyOpen = displayClosure <= 1;

	const handlePointerDown = (e: React.PointerEvent) => {
		// Right/middle clicks only open the inspector, never start a drag.
		if ("button" in e && typeof e.button === "number" && e.button !== 0) return;
		isPointerDown.current = true;
		startDragY.current = e.clientY;
		startDragClosure.current = displayClosure;
		setIsDragging(false);
	};

	const handlePointerMove = (e: React.PointerEvent) => {
		if (e.buttons !== 1) return;

		const deltaY = e.clientY - startDragY.current; // Positive = Down
		const pxRange = 250;
		const deltaPercent = (deltaY / pxRange) * 100;

		let nextClosure = startDragClosure.current + deltaPercent;
		nextClosure = Math.max(0, Math.min(100, nextClosure));

		if (!isDragging && Math.abs(deltaY) > 5) {
			setIsDragging(true);
			haptic.light();
		}

		if (isDragging) {
			e.preventDefault();
			setLocalClosure(nextClosure);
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
			commitClosure(displayClosure);
			setIsDragging(false);
			haptic.success();
		} else {
			setOpen(true);
			haptic.light();
		}
		setTimeout(() => setLocalClosure(null), 1000);
	};

	const handlePointerLeave = () => {
		if (!isPointerDown.current) return;
		isPointerDown.current = false;
		if (isDragging) {
			commitClosure(displayClosure);
			setIsDragging(false);
			haptic.success();
			setTimeout(() => setLocalClosure(null), 1000);
		}
	};

	const toggleCover = (e: React.MouseEvent) => {
		e.stopPropagation();
		if (currentClosure > 50) cover.openCover({ target: entityId });
		else cover.closeCover({ target: entityId });
		haptic.success();
	};

	const handleOpen = () => {
		cover.openCover({ target: entityId });
		haptic.success();
	};
	const handleClose = () => {
		cover.closeCover({ target: entityId });
		haptic.success();
	};
	const handleStop = () => {
		cover.stopCover({ target: entityId });
		haptic.light();
	};

	return (
		<>
			<motion.div
				initial={{ opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				transition={{ duration: 0.4 }}
				className="relative h-full min-h-0 select-none touch-none rounded-[24px] overflow-hidden bg-black"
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
					whileTap={{ scale: 0.98 }}
					className={cn(
						"relative h-full w-full min-h-0 flex flex-col justify-between p-4 cursor-pointer group overflow-hidden",
						"bg-zinc-900/40",
						"border border-white/10 ring-1 ring-white/5 ring-inset",
						isDragging ? "cursor-ns-resize" : "",
						className,
					)}
				>
					{/* --- Shutter Visual --- */}
					<ShutterVisual closure={displayClosure} />

					{/* Active Interaction Overlay */}
					<AnimatePresence>
						{isDragging && (
							<motion.div
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								className="absolute inset-0 pointer-events-none z-10 bg-black/10"
							/>
						)}
					</AnimatePresence>

					{/* Header */}
					<div className="relative z-20 flex justify-between items-start pointer-events-none w-full">
						<div className="flex items-center gap-2.5 min-w-0 flex-1 mr-1">
							<div
								className={cn(
									"p-2.5 rounded-full backdrop-blur-md transition-all duration-300 shadow-sm ring-1 ring-inset shrink-0",
									!isFullyOpen
										? "bg-white/10 text-white ring-white/10"
										: "bg-black/20 text-zinc-500 ring-white/5",
								)}
							>
								<Blinds className="w-5 h-5" />
							</div>
							<div className="flex flex-col gap-0.5 min-w-0 w-full">
								<span className="text-sm font-semibold text-white/90 truncate w-full drop-shadow-md">
									{friendlyName}
								</span>
								{isMoving && (
									<div className="flex items-center gap-1.5 text-[10px] font-medium text-cyan-400 uppercase tracking-wider">
										<Activity className="w-3 h-3 animate-pulse" />
										<span>{state === "opening" ? "Opening" : "Closing"}</span>
									</div>
								)}
							</div>
						</div>

						{/* Quick Toggle Button - Fixed Width to prevent crush */}
						<div className="pointer-events-auto shrink-0 pl-1">
							<button
								onClick={toggleCover}
								className={cn(
									"flex items-center justify-center w-10 h-10 rounded-full backdrop-blur-xl border transition-all active:scale-90 hover:scale-105 shadow-lg",
									!isFullyOpen
										? "bg-white/10 border-white/20 text-white hover:bg-white/20"
										: "bg-white/5 border-white/10 text-zinc-500 hover:bg-white/10 hover:text-zinc-300",
								)}
							>
								{!isFullyOpen ? (
									<ArrowUp className="w-5 h-5" />
								) : (
									<ArrowDown className="w-5 h-5" />
								)}
							</button>
						</div>
					</div>

					{/* Bottom Area */}
					<div className="relative z-20 mt-auto pointer-events-none flex items-end justify-between px-1 pb-1 w-full gap-2">
						<div className="flex flex-col min-w-0">
							<div className="flex items-baseline gap-1">
								<motion.span
									className="text-3xl font-light tracking-tight text-white drop-shadow-xl"
									key={Math.round(displayClosure)}
								>
									{Math.round(displayClosure)}
								</motion.span>
								<span className="text-base text-zinc-400 font-medium mb-1 drop-shadow-md">
									%
								</span>
							</div>
						</div>

						{/* Status Label - Allow shrink if needed */}
						<div className="flex flex-col items-end shrink-0">
							<span
								className={cn(
									"text-xs font-semibold uppercase tracking-wider transition-colors duration-300 drop-shadow-md px-2 py-1 rounded-lg bg-black/30 backdrop-blur-md border border-white/10 whitespace-nowrap",
									isFullyClosed
										? "text-red-400"
										: isFullyOpen
											? "text-green-400"
											: "text-zinc-300",
								)}
							>
								{isFullyClosed
									? "Fermé"
									: isFullyOpen
										? "Ouvert"
										: `${Math.round(displayClosure)}%`}
							</span>
						</div>
					</div>
				</motion.div>
			</motion.div>

			{/* --- INSPECTOR DIALOG --- */}
			<Dialog
				open={open}
				onOpenChange={(v) => {
					if (!v) setLocalClosure(null);
					setOpen(v);
				}}
			>
				<DialogContent className="bg-[#09090b] border-white/10 p-0 overflow-hidden sm:max-w-[420px] sm:rounded-[32px] shadow-2xl">
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName}</DialogTitle>
					</DialogHeader>

					{/* Header */}
					<div className="relative pt-8 pb-6 px-6 flex flex-col items-center justify-center border-b border-white/5 bg-white/[0.02]">
						<h2 className="text-lg font-semibold text-white">{friendlyName}</h2>
						<span className="text-sm text-zinc-500">
							{isFullyClosed
								? "Fermé"
								: isFullyOpen
									? "Ouvert"
									: `${Math.round(displayClosure)}% Closed`}
						</span>
						<button
							onClick={() => setShowSettings(!showSettings)}
							className="absolute top-6 right-6 p-2 rounded-full hover:bg-white/10 text-zinc-500 hover:text-white transition-colors"
						>
							<Settings className="w-5 h-5" />
						</button>
					</div>

					<div className="px-6 pb-8 min-h-[350px]">
						<AnimatePresence mode="wait">
							{!showSettings ? (
								<motion.div
									key="controls"
									initial={{ opacity: 0, x: -20 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: 20 }}
									className="flex flex-col gap-6 py-6"
								>
									{/* Large Visual Slider */}
									<div className="relative h-72 w-full bg-[#1c1c1e] rounded-[24px] border border-white/10 overflow-hidden flex flex-col shadow-inner group">
										<ShutterVisual
											closure={displayClosure}
											className="opacity-100"
										/>

										<Slider
											orientation="vertical"
											value={[100 - displayClosure]}
											min={0}
											max={100}
											step={1}
											onValueChange={(vals) => setLocalClosure(100 - vals[0])}
											onValueCommit={(vals) => {
												commitClosure(100 - vals[0]);
												haptic.success();
											}}
											className="absolute inset-0 z-20 w-full h-full opacity-0 cursor-ns-resize"
										/>

										{/* Hint Icon */}
										<div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
											<GripHorizontal className="w-10 h-10 text-white/30" />
										</div>
									</div>

									{/* Controls */}
									<div className="grid grid-cols-3 gap-3">
										<button
											onClick={handleClose}
											className="h-14 rounded-2xl bg-zinc-800/50 hover:bg-zinc-800 flex flex-col items-center justify-center text-zinc-400 hover:text-white border border-white/5 active:scale-95 transition-all gap-1"
										>
											<ChevronDown className="w-5 h-5" />
											<span className="text-[10px] font-medium uppercase">
												Close
											</span>
										</button>
										<button
											onClick={handleStop}
											className="h-14 rounded-2xl bg-zinc-800/50 hover:bg-zinc-800 flex flex-col items-center justify-center text-orange-400 border border-white/5 active:scale-95 transition-all gap-1"
										>
											<Square className="w-4 h-4 fill-current" />
											<span className="text-[10px] font-medium uppercase">
												Stop
											</span>
										</button>
										<button
											onClick={handleOpen}
											className="h-14 rounded-2xl bg-zinc-800/50 hover:bg-zinc-800 flex flex-col items-center justify-center text-zinc-400 hover:text-white border border-white/5 active:scale-95 transition-all gap-1"
										>
											<ChevronUp className="w-5 h-5" />
											<span className="text-[10px] font-medium uppercase">
												Open
											</span>
										</button>
									</div>
								</motion.div>
							) : (
								<motion.div
									key="settings"
									initial={{ opacity: 0, x: 20 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: -20 }}
									className="space-y-4 pt-4"
								>
									<div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5">
										<div className="flex items-center gap-3">
											<Sun className="w-5 h-5 text-zinc-400" />
											<span className="text-sm font-medium text-zinc-200">
												Sun Protection
											</span>
										</div>
										<Switch />
									</div>
									<div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5">
										<div className="flex items-center gap-3">
											<Layers className="w-5 h-5 text-zinc-400" />
											<span className="text-sm font-medium text-zinc-200">
												Invert Position
											</span>
										</div>
										<Switch />
									</div>
									<button
										onClick={() => setShowSettings(false)}
										className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium mt-4"
									>
										Done
									</button>
								</motion.div>
							)}
						</AnimatePresence>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
