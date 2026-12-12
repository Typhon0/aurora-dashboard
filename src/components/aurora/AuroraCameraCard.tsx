import {
	type EntityName,
	type FilterByDomain,
	useCamera,
	useEntity,
	useLogs,
} from "@hakit/core";
import { format } from "date-fns";
import {
	Activity,
	Camera,
	History,
	Mic,
	MicOff,
	RefreshCw,
} from "lucide-react";
import { motion, useMotionValue, useTransform } from "motion/react";
import type React from "react";
import { useRef, useState } from "react";
import { withUniqueLogKeys } from "../../lib/historyUtils";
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
import { AuroraCameraPlayer } from "./camera/AuroraCameraPlayer";

interface AuroraCameraCardProps {
	entityId: EntityName;
	relatedEntityIds?: EntityName[];
	className?: string;
}

const hapticLight = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(10);
};
const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};

function CameraLogbookList({ entityId }: { entityId: EntityName }) {
	const logs = useLogs(entityId, { hoursToShow: 24 });

	if (logs.length === 0) {
		return (
			<div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-zinc-500">
				No activity recorded in the last 24h.
			</div>
		);
	}

	return (
		<div className="flex-1 overflow-y-auto p-3 space-y-1.5 [contain:content] will-change-[scroll-position]">
			{withUniqueLogKeys(logs.slice(0, 30)).map(({ key, entry }) => (
				<div
					key={key}
					className="flex items-start gap-3 p-2.5 rounded-xl bg-white/5 border border-white/5"
				>
					<div className="w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 mt-0.5">
						<Activity className="w-3.5 h-3.5 text-orange-400" />
					</div>
					<div className="flex-1 min-w-0">
						<div className="flex items-center justify-between gap-2">
							<p className="text-xs font-medium text-zinc-200 truncate">
								{entry.state || entry.name}
							</p>
							<span className="text-[10px] text-zinc-500 shrink-0">
								{format(new Date(entry.when * 1000), "HH:mm")}
							</span>
						</div>
						{entry.message && (
							<p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
								{entry.message}
							</p>
						)}
					</div>
				</div>
			))}
		</div>
	);
}

function LinkedMotionBadge({ entityId }: { entityId: EntityName }) {
	const sensor = useEntity(entityId, { returnNullIfNotFound: true });
	if (!sensor) return null;
	const active = sensor.state === "on" || sensor.state === "detected";
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1 text-xs",
				active ? "text-amber-300" : "text-zinc-400",
			)}
		>
			<Activity className="w-3 h-3" />
			{sensor.attributes?.friendly_name || entityId}: {sensor.state}
		</span>
	);
}

export const AuroraCameraCard: React.FC<AuroraCameraCardProps> = ({
	entityId,
	relatedEntityIds,
	className,
}) => {
	const [open, setOpen] = useState(false);
	const [isPressed, setIsPressed] = useState(false);
	const [isMuted, setIsMuted] = useState(true);
	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const camera = useCamera(entityId as FilterByDomain<EntityName, "camera">, {
		poster: true,
		stream: open,
	});

	const friendlyName =
		camera.attributes?.friendly_name ||
		entityId.split(".")[1]?.replace(/_/g, " ") ||
		"Camera";
	const previewImage =
		camera.poster.url ||
		(camera.attributes?.entity_picture as string | undefined) ||
		undefined;
	const motionSensorId = relatedEntityIds?.[0];
	const activeLogEntityId = motionSensorId || entityId;

	// Zoom Interaction State (Tile)
	const y = useMotionValue(0);
	const scale = useTransform(y, [-150, 0, 150], [2.2, 1, 0.85]);

	const handleTouchStart = () => {
		setIsPressed(true);
		longPressTimer.current = setTimeout(() => {
			setOpen(true);
			hapticSuccess();
			setIsPressed(false);
		}, 500);
	};

	const handleTouchEnd = () => {
		if (longPressTimer.current) {
			clearTimeout(longPressTimer.current);
			longPressTimer.current = null;
		}
		setIsPressed(false);
	};

	const isRecording = camera.state === "recording";
	const isStreaming = camera.state === "streaming" || isRecording;

	return (
		<>
			<motion.div
				initial={{ opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				className={cn("relative h-full col-span-2 row-span-2", className)}
				onTouchStart={handleTouchStart}
				onTouchEnd={handleTouchEnd}
				onMouseDown={handleTouchStart}
				onMouseUp={handleTouchEnd}
				onMouseLeave={handleTouchEnd}
			>
				<AuroraCard
					className={cn(
						"relative flex flex-col p-0 cursor-pointer overflow-hidden group select-none touch-none",
						"h-full w-full rounded-[24px]",
						"bg-zinc-900/40 backdrop-blur-3xl",
						"ring-1 ring-white/10 ring-inset border border-white/5",
						"shadow-xl shadow-black/20",
						isPressed
							? "scale-[0.98]"
							: "hover:bg-zinc-900/50 active:scale-[0.98]",
						"transition-all duration-200",
					)}
					onClick={() => {
						if (!isPressed) {
							setOpen(true);
							hapticLight();
						}
					}}
				>
					<div className="absolute inset-0 overflow-hidden bg-black">
						<motion.div className="w-full h-full" style={{ scale }}>
							{previewImage ? (
								<img
									src={previewImage}
									alt={friendlyName}
									className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
								/>
							) : (
								<div className="w-full h-full bg-zinc-800 flex items-center justify-center">
									<Camera className="w-10 h-10 text-zinc-600" />
								</div>
							)}
						</motion.div>
					</div>

					<div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 pointer-events-none" />

					<motion.div
						className="absolute inset-0 z-20"
						drag="y"
						dragConstraints={{ top: 0, bottom: 0 }}
						dragElastic={0.1}
						style={{ y }}
					/>

					<div className="absolute top-4 left-4 right-4 flex justify-between items-start z-30 pointer-events-none">
						<div className="flex items-center gap-2 bg-zinc-900/85 px-3 py-1.5 rounded-full border border-white/15">
							<div
								className={cn(
									"w-2 h-2 rounded-full",
									isStreaming ? "bg-red-500 animate-pulse" : "bg-emerald-400",
								)}
							/>
							<span className="text-xs font-medium text-white uppercase tracking-wide">
								{camera.state || "idle"}
							</span>
						</div>
					</div>

					<div className="absolute bottom-4 left-4 right-4 flex justify-between items-end z-30 pointer-events-none">
						<div className="min-w-0 pr-3">
							<h3 className="text-white font-medium text-lg leading-tight truncate">
								{friendlyName}
							</h3>
							{motionSensorId ? (
								<LinkedMotionBadge entityId={motionSensorId} />
							) : (
								<p className="text-zinc-400 text-xs">
									{camera.stream.error
										? "Snapshot fallback"
										: "Tap to view live feed"}
								</p>
							)}
						</div>

						<div className="flex items-center gap-2 shrink-0">
							<button
								type="button"
								aria-label={isMuted ? "Unmute" : "Mute"}
								onClick={(e) => {
									e.stopPropagation();
									setIsMuted((prev) => !prev);
									hapticLight();
								}}
								className={cn(
									"pointer-events-auto w-8 h-8 rounded-full flex items-center justify-center border border-white/15 transition-colors",
									isMuted
										? "bg-zinc-900/85 text-white/60"
										: "bg-white text-black",
								)}
							>
								{isMuted ? (
									<MicOff className="w-4 h-4" />
								) : (
									<Mic className="w-4 h-4" />
								)}
							</button>
						</div>
					</div>
				</AuroraCard>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[900px] sm:rounded-[32px] p-0 overflow-hidden gap-0 max-h-[90vh] flex flex-col md:flex-row"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName} Stream</DialogTitle>
						<DialogDescription>
							Live camera stream and activity
						</DialogDescription>
					</DialogHeader>

					<div className="flex-1 flex flex-col bg-black relative overflow-hidden min-h-[280px]">
						<div className="flex-1 relative overflow-hidden flex items-center justify-center bg-zinc-950">
							{open && (
								<AuroraCameraPlayer
									entityId={entityId}
									streamUrl={camera.stream.url}
									posterUrl={previewImage}
									mjpegUrl={camera.mjpeg.url}
									shouldRenderMJPEG={camera.mjpeg.shouldRenderMJPEG}
									frontendStreamTypes={camera.frontend_stream_types}
									muted={isMuted}
								/>
							)}
						</div>

						<div className="px-4 py-3 bg-zinc-950/90 border-t border-white/10 flex items-center justify-between gap-3">
							<div className="min-w-0">
								<p className="text-sm font-medium text-white truncate">
									{friendlyName}
								</p>
								<p className="text-xs text-zinc-400">
									{camera.frontend_stream_types.length > 0
										? camera.frontend_stream_types.join(" / ").toUpperCase()
										: "MJPEG / Snapshot"}
								</p>
							</div>
							<div className="flex items-center gap-2">
								<button
									type="button"
									aria-label={isMuted ? "Unmute" : "Mute"}
									onClick={() => setIsMuted((prev) => !prev)}
									className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors"
								>
									{isMuted ? (
										<MicOff className="w-4 h-4" />
									) : (
										<Mic className="w-4 h-4" />
									)}
								</button>
								<button
									type="button"
									aria-label="Refresh Camera"
									onClick={() => {
										void camera.poster.refresh();
										void camera.stream.refresh();
										hapticLight();
									}}
									className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors"
								>
									<RefreshCw className="w-4 h-4" />
								</button>
							</div>
						</div>
					</div>

					<div className="w-full md:w-[320px] bg-zinc-950/75 border-t md:border-t-0 md:border-l border-white/10 flex flex-col">
						<div className="p-4 border-b border-white/5 flex items-center justify-between">
							<h3 className="text-sm font-medium text-white flex items-center gap-2">
								<History className="w-4 h-4 text-zinc-400" />
								Recent Activity
							</h3>
							<span className="text-[11px] text-zinc-500">24h</span>
						</div>

						{open && (
							<AuroraErrorBoundary
								label="Camera Logbook"
								fallback={
									<div className="p-6 text-xs text-zinc-500 text-center">
										Logbook unavailable for {activeLogEntityId}
									</div>
								}
							>
								<CameraLogbookList entityId={activeLogEntityId} />
							</AuroraErrorBoundary>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
