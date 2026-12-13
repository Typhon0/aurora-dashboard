import { type EntityName, useEntity, useService, useStore } from "@hakit/core";
import {
	Activity,
	AlertTriangle,
	Delete,
	DoorOpen,
	Home,
	List,
	Lock,
	Moon,
	Shield,
	ShieldAlert,
	ShieldCheck,
	Unlock,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "../../lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { AuroraErrorBoundary } from "./base/AuroraErrorBoundary";
import { EntityLogbookList } from "./base/EntityLogbookList";

interface AuroraAlarmCardProps {
	entityId: EntityName;
	relatedEntityIds?: EntityName[];
	className?: string;
	titleOverride?: string;
}

const SECURITY_DEVICE_CLASSES = new Set([
	"door",
	"window",
	"motion",
	"garage_door",
	"opening",
	"lock",
	"smoke",
	"tamper",
	"safety",
]);

const ACTIVE_SENSOR_STATES = new Set([
	"on",
	"open",
	"detected",
	"unlocked",
	"unsafe",
]);

const haptic = {
	light: () => typeof navigator !== "undefined" && navigator.vibrate?.(10),
	selection: () => typeof navigator !== "undefined" && navigator.vibrate?.(15),
	success: () =>
		typeof navigator !== "undefined" && navigator.vibrate?.([10, 30, 10]),
	error: () =>
		typeof navigator !== "undefined" && navigator.vibrate?.([50, 50, 50]),
};

const ALARM_STATES = {
	disarmed: {
		label: "Disarmed",
		color: "#10b981",
		icon: Unlock,
		gradient: "from-emerald-500/20 to-emerald-500/5",
	},
	armed_home: {
		label: "Armed Home",
		color: "#f59e0b",
		icon: Home,
		gradient: "from-amber-500/20 to-amber-500/5",
	},
	armed_away: {
		label: "Armed Away",
		color: "#ef4444",
		icon: ShieldCheck,
		gradient: "from-red-500/20 to-red-500/5",
	},
	armed_night: {
		label: "Armed Night",
		color: "#6366f1",
		icon: Moon,
		gradient: "from-indigo-500/20 to-indigo-500/5",
	},
	pending: {
		label: "Pending",
		color: "#eab308",
		icon: Activity,
		gradient: "from-yellow-500/20 to-yellow-500/5",
	},
	triggered: {
		label: "TRIGGERED",
		color: "#f43f5e",
		icon: ShieldAlert,
		gradient: "from-rose-500/40 to-rose-500/10",
	},
	unavailable: {
		label: "Offline",
		color: "#71717a",
		icon: AlertTriangle,
		gradient: "from-zinc-500/20 to-zinc-500/5",
	},
};

const KeypadButton = ({
	value,
	onClick,
	special,
	className,
	"aria-label": ariaLabel,
}: {
	value: string | React.ReactNode;
	onClick: () => void;
	special?: boolean;
	className?: string;
	"aria-label"?: string;
}) => (
	<motion.button
		type="button"
		aria-label={ariaLabel}
		whileTap={{ scale: 0.85, backgroundColor: "rgba(255,255,255,0.15)" }}
		onClick={() => {
			onClick();
			haptic.light();
		}}
		className={cn(
			"w-16 h-16 rounded-full flex items-center justify-center text-2xl font-light transition-all select-none",
			special
				? "bg-transparent text-zinc-500 hover:text-white"
				: "bg-white/5 text-white border border-white/10 shadow-sm hover:bg-white/10",
			className,
		)}
	>
		{value}
	</motion.button>
);

function SecuritySensorRow({ entityId }: { entityId: EntityName }) {
	const sensor = useEntity(entityId, { returnNullIfNotFound: true });
	const state = String(sensor?.state ?? "unknown");
	const isOpen = ACTIVE_SENSOR_STATES.has(state);
	const deviceClass = String(sensor?.attributes?.device_class || "sensor");
	const name =
		sensor?.attributes?.friendly_name ||
		entityId.split(".")[1]?.replace(/_/g, " ") ||
		entityId;

	return (
		<div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
			<div className="flex items-center gap-3 min-w-0">
				<div
					className={cn(
						"w-2 h-2 rounded-full shrink-0",
						isOpen ? "bg-amber-500 shadow-[0_0_8px_#f59e0b]" : "bg-emerald-500",
					)}
				/>
				<span className="text-sm font-medium text-zinc-200 truncate">
					{name}
				</span>
			</div>
			<span
				className={cn(
					"text-xs font-medium px-2 py-0.5 rounded-full capitalize shrink-0",
					isOpen
						? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
						: "text-zinc-500",
				)}
			>
				{deviceClass === "motion" ? (isOpen ? "Motion" : "Clear") : state}
			</span>
		</div>
	);
}

export const AuroraAlarmCard: React.FC<AuroraAlarmCardProps> = ({
	entityId,
	relatedEntityIds,
	className,
	titleOverride,
}) => {
	const rawEntity = useEntity(entityId, { returnNullIfNotFound: true });
	const entity = rawEntity ?? {
		state: "disarmed",
		attributes: { friendly_name: titleOverride || "Alarm System" },
	};
	const alarm = useService("alarm_control_panel");
	const friendlyName =
		titleOverride ||
		entity.attributes.friendly_name?.replace(" Alarm", "") ||
		"Alarm";

	const [open, setOpen] = useState(false);
	const [showDetails, setShowDetails] = useState(false);
	const [code, setCode] = useState("");

	const relatedKey = relatedEntityIds?.join(",") ?? "";

	// Primitive selector returning only the open/active sensor count so background
	// updates on unrelated entities never re-render this alarm tile.
	const openSensors = useStore((s) => {
		const entities = s.entities;
		if (!entities) return 0;
		const explicit = relatedKey ? relatedKey.split(",") : null;
		if (explicit) {
			let count = 0;
			for (const id of explicit) {
				if (ACTIVE_SENSOR_STATES.has(String(entities[id]?.state ?? ""))) {
					count += 1;
				}
			}
			return count;
		}
		let count = 0;
		for (const [id, ent] of Object.entries(entities)) {
			if (!id.startsWith("binary_sensor.")) continue;
			const dc = String(
				(ent as { attributes?: { device_class?: string } })?.attributes
					?.device_class ?? "",
			);
			if (
				SECURITY_DEVICE_CLASSES.has(dc) &&
				ACTIVE_SENSOR_STATES.has(
					String((ent as { state?: string })?.state ?? ""),
				)
			) {
				count += 1;
			}
		}
		return count;
	});

	// Scoped list of sensor IDs resolved only while Details view is active
	const detailSensorSignature = useStore((s) => {
		if (!open || !showDetails || !s.entities) return "";
		if (relatedKey) return relatedKey;
		return Object.entries(s.entities)
			.filter(([id, ent]) => {
				if (!id.startsWith("binary_sensor.")) return false;
				const dc = String(
					(ent as { attributes?: { device_class?: string } })?.attributes
						?.device_class ?? "",
				);
				return SECURITY_DEVICE_CLASSES.has(dc);
			})
			.map(([id]) => id)
			.sort()
			.join(",");
	});

	const detailSensorIds = useMemo(
		() =>
			detailSensorSignature
				? (detailSensorSignature.split(",") as EntityName[])
				: [],
		[detailSensorSignature],
	);

	const rawState = entity.state as keyof typeof ALARM_STATES;
	const stateData = ALARM_STATES[rawState] || ALARM_STATES.unavailable;
	const isArmed =
		rawState.includes("armed") ||
		rawState === "pending" ||
		rawState === "triggered";
	const isTriggered = rawState === "triggered";

	const handleDigit = (digit: string) => {
		if (code.length < 6) setCode((prev) => prev + digit);
	};

	const handleDelete = () => {
		setCode((prev) => prev.slice(0, -1));
	};

	const handleAction = async (
		action: "disarm" | "arm_home" | "arm_away" | "arm_night",
	) => {
		if (action === "disarm" && code.length < 4) {
			haptic.error();
			toast.error("Enter code to disarm");
			return;
		}

		haptic.selection();
		try {
			if (action === "disarm") {
				await alarm.alarmDisarm({ target: entityId, serviceData: { code } });
				toast.success("System Disarmed");
			} else {
				if (action === "arm_home")
					await alarm.alarmArmHome({ target: entityId, serviceData: { code } });
				if (action === "arm_away")
					await alarm.alarmArmAway({ target: entityId, serviceData: { code } });
				if (action === "arm_night")
					await alarm.alarmArmNight({
						target: entityId,
						serviceData: { code },
					});
				toast.success(`Arming ${action.split("_")[1]}...`);
			}
			setCode("");
			setOpen(false);
			haptic.success();
		} catch {
			haptic.error();
			toast.error("Failed to update alarm");
		}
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
					"relative h-full w-full flex flex-col justify-between p-5 select-none cursor-pointer overflow-hidden",
					"rounded-[32px]",
					"bg-zinc-900/40 backdrop-blur-3xl",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"group transition-all duration-500",
					className,
				)}
			>
				<div
					className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${stateData.color}15 0%, transparent 70%)`,
					}}
				/>

				{isTriggered && (
					<div className="absolute inset-0 bg-rose-500/20 animate-pulse pointer-events-none" />
				)}

				<div className="relative z-10 flex justify-between items-start">
					<div className="flex items-center gap-2.5">
						<stateData.icon
							className="w-5 h-5 transition-colors duration-300"
							style={{ color: stateData.color }}
							strokeWidth={2}
						/>
						<span className="text-sm font-medium text-zinc-400 group-hover:text-zinc-200 transition-colors truncate max-w-[120px]">
							{friendlyName}
						</span>
					</div>

					<div
						className={cn(
							"w-1.5 h-1.5 rounded-full transition-colors shadow-[0_0_8px_currentColor]",
							isTriggered ? "animate-ping" : "",
						)}
						style={{ backgroundColor: stateData.color, color: stateData.color }}
					/>
				</div>

				<div className="relative z-10 mt-auto pl-0.5">
					<div className="flex flex-col gap-1 group-hover:-translate-y-1 transition-transform duration-500 ease-out">
						<span
							className="text-2xl font-light tracking-tight text-white/90 truncate"
							style={{ textShadow: `0 0 20px ${stateData.color}40` }}
						>
							{stateData.label}
						</span>
						{!isArmed && openSensors > 0 ? (
							<span className="text-xs font-medium text-amber-500 flex items-center gap-1">
								<AlertTriangle className="w-3 h-3" /> {openSensors} Sensors Open
							</span>
						) : (
							<span className="text-xs font-medium text-zinc-500">
								{isArmed ? "All Secure" : "System Ready"}
							</span>
						)}
					</div>
				</div>
			</motion.div>

			<Dialog
				open={open}
				onOpenChange={(v) => {
					if (!v) {
						setCode("");
						setShowDetails(false);
					}
					setOpen(v);
				}}
			>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-[#09090b] border-white/10 p-0 overflow-hidden sm:max-w-[400px] sm:rounded-[32px] shadow-2xl"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{friendlyName}</DialogTitle>
					</DialogHeader>

					<div className="relative pt-8 pb-6 px-6 flex flex-col items-center justify-center border-b border-white/5 bg-white/[0.02]">
						<h2 className="text-lg font-semibold text-white">{friendlyName}</h2>
						<span
							className="text-sm transition-colors mt-1"
							style={{ color: stateData.color }}
						>
							{stateData.label}
						</span>

						<button
							type="button"
							aria-label={
								showDetails ? "Show Keypad" : "Show Sensors & History"
							}
							onClick={() => setShowDetails(!showDetails)}
							className={cn(
								"absolute top-6 right-6 p-2 rounded-full transition-colors",
								showDetails
									? "bg-white/10 text-white"
									: "hover:bg-white/10 text-zinc-500 hover:text-white",
							)}
						>
							{showDetails ? (
								<Shield className="w-5 h-5" />
							) : (
								<List className="w-5 h-5" />
							)}
						</button>
					</div>

					<div className="px-6 pb-8 min-h-[400px]">
						<AnimatePresence mode="wait">
							{!showDetails ? (
								<motion.div
									key="controls"
									initial={{ opacity: 0, x: -20 }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, x: 20 }}
									className="flex flex-col h-full pt-6"
								>
									<div className="flex-1 flex flex-col items-center justify-center min-h-[80px]">
										{!isArmed && code.length === 0 ? (
											<span className="text-zinc-400 text-sm">
												Select mode to arm
											</span>
										) : (
											<div className="flex gap-4">
												{[0, 1, 2, 3].map((i) => (
													<div
														key={i}
														className={cn(
															"w-3 h-3 rounded-full transition-all duration-200",
															code.length > i
																? "bg-white scale-125 shadow-[0_0_8px_white]"
																: "bg-zinc-800 border border-white/10",
														)}
													/>
												))}
											</div>
										)}
									</div>

									{!isArmed && code.length === 0 ? (
										<div className="grid grid-cols-2 gap-3 mb-6">
											<button
												type="button"
												onClick={() => handleAction("arm_home")}
												className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 transition-all flex flex-col items-center gap-2 group"
											>
												<Home className="w-6 h-6 text-amber-500 group-hover:scale-110 transition-transform" />
												<span className="text-sm font-medium text-amber-200">
													Arm Home
												</span>
											</button>
											<button
												type="button"
												onClick={() => handleAction("arm_away")}
												className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 transition-all flex flex-col items-center gap-2 group"
											>
												<ShieldCheck className="w-6 h-6 text-red-500 group-hover:scale-110 transition-transform" />
												<span className="text-sm font-medium text-red-200">
													Arm Away
												</span>
											</button>
											<button
												type="button"
												onClick={() => handleAction("arm_night")}
												className="col-span-2 p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 hover:bg-indigo-500/20 transition-all flex items-center justify-center gap-3 group"
											>
												<Moon className="w-5 h-5 text-indigo-400" />
												<span className="text-sm font-medium text-indigo-200">
													Arm Night
												</span>
											</button>
										</div>
									) : (
										<div className="grid grid-cols-3 gap-x-6 gap-y-4 mx-auto my-2">
											{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
												<KeypadButton
													key={num}
													value={String(num)}
													onClick={() => handleDigit(String(num))}
												/>
											))}
											<KeypadButton
												value={<Delete className="w-6 h-6" />}
												onClick={handleDelete}
												special
											/>
											<KeypadButton
												value="0"
												onClick={() => handleDigit("0")}
											/>
											<KeypadButton
												aria-label={isArmed ? "Disarm" : "Arm Away"}
												value={
													isArmed ? (
														<Unlock className="w-6 h-6 text-emerald-400" />
													) : (
														<Lock className="w-6 h-6 text-red-400" />
													)
												}
												onClick={() =>
													handleAction(isArmed ? "disarm" : "arm_away")
												}
												className={cn(
													isArmed
														? "bg-emerald-500/20 border-emerald-500/30"
														: "bg-red-500/20 border-red-500/30",
												)}
											/>
										</div>
									)}
								</motion.div>
							) : (
								<div
									className="aurora-fade-panel space-y-6 pt-4"
									data-state="open"
								>
									<div className="space-y-3">
										<h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider px-1 flex items-center gap-2">
											<DoorOpen className="w-3.5 h-3.5" />
											Sensors ({detailSensorIds.length})
										</h3>
										{detailSensorIds.length === 0 ? (
											<p className="text-xs text-zinc-500 px-1">
												No security binary sensors linked or detected.
											</p>
										) : (
											<div className="space-y-2 max-h-[160px] overflow-y-auto pr-2 custom-scrollbar [contain:content] will-change-[scroll-position]">
												{detailSensorIds.map((sensorId) => (
													<SecuritySensorRow
														key={sensorId}
														entityId={sensorId}
													/>
												))}
											</div>
										)}
									</div>

									<div className="space-y-3">
										<h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider px-1">
											Recent Activity (72h)
										</h3>
										{open && showDetails && (
											<AuroraErrorBoundary label="Alarm Activity">
												<EntityLogbookList
													entityId={entityId}
													hoursToShow={72}
													maxItems={15}
													className="max-h-[180px]"
													renderIcon={(action) =>
														action.toLowerCase().includes("arm") ? (
															<Lock className="w-3.5 h-3.5 text-white" />
														) : (
															<Unlock className="w-3.5 h-3.5 text-zinc-400" />
														)
													}
												/>
											</AuroraErrorBoundary>
										)}
									</div>
								</div>
							)}
						</AnimatePresence>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
