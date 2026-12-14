import { type EntityName, useService, useStore } from "@hakit/core";
import {
	BatteryCharging,
	Car,
	Fan,
	Gauge,
	Lock,
	Unlock,
	Zap,
} from "lucide-react";
import { motion } from "motion/react";
import type React from "react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "../../lib/utils";
import { getVehicleSignature, resolveVehicleSnapshot } from "../../lib/vehicle";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Switch } from "../ui/switch";
import { AuroraCard } from "./base/AuroraCard";

interface AuroraCarCardProps {
	entityId: EntityName;
	relatedEntityIds?: EntityName[];
	className?: string;
	carImage?: string;
	carName?: string;
	/**
	 * `cell` is the compact room-cell face: battery and range, no photo, the
	 * same modal. `default` keeps the standalone grid card.
	 */
	variant?: "default" | "cell";
}

const hapticLight = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(10);
};
const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};
const hapticHeavy = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate(50);
};

const TireWidget = ({
	fl,
	fr,
	rl,
	rr,
}: {
	fl?: number;
	fr?: number;
	rl?: number;
	rr?: number;
}) => {
	const getStatusColor = (pressure?: number) => {
		if (pressure === undefined) return "text-zinc-500";
		if (pressure < 200) return "text-red-500";
		if (pressure > 300) return "text-orange-500";
		return "text-emerald-500";
	};

	const fmt = (val?: number) => (val !== undefined ? `${val}` : "--");

	return (
		<div className="relative w-32 h-48 mx-auto">
			<div className="absolute inset-0 border-2 border-white/10 rounded-[2rem] opacity-50" />
			<div className="absolute top-4 left-0 -translate-x-1/2 bg-zinc-900/90 px-2 py-1 rounded-lg border border-white/10">
				<span className={cn("text-xs font-bold", getStatusColor(fl))}>
					{fmt(fl)}
				</span>
			</div>
			<div className="absolute top-4 right-0 translate-x-1/2 bg-zinc-900/90 px-2 py-1 rounded-lg border border-white/10">
				<span className={cn("text-xs font-bold", getStatusColor(fr))}>
					{fmt(fr)}
				</span>
			</div>
			<div className="absolute bottom-8 left-0 -translate-x-1/2 bg-zinc-900/90 px-2 py-1 rounded-lg border border-white/10">
				<span className={cn("text-xs font-bold", getStatusColor(rl))}>
					{fmt(rl)}
				</span>
			</div>
			<div className="absolute bottom-8 right-0 translate-x-1/2 bg-zinc-900/90 px-2 py-1 rounded-lg border border-white/10">
				<span className={cn("text-xs font-bold", getStatusColor(rr))}>
					{fmt(rr)}
				</span>
			</div>
		</div>
	);
};

/**
 * A car's lock, battery and range modules publish their own friendly name. The
 * room cell already names the reading on its second line, so the trailing role
 * word is dropped instead of printing "Tesla Model 3 Highland Lock".
 */
const CELL_ROLE_SUFFIX =
	/\s+(?:lock|verrou|battery(?:\s+level)?|batterie|range|autonomie)$/i;

const cellDisplayName = (name: string): string =>
	name.replace(CELL_ROLE_SUFFIX, "").trim() || name;

export const AuroraCarCard: React.FC<AuroraCarCardProps> = ({
	entityId,
	relatedEntityIds,
	className,
	carImage = "https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=1000&auto=format&fit=crop",
	carName,
	variant = "default",
}) => {
	const lockService = useService("lock");
	const switchService = useService("switch");
	const climateService = useService("climate");

	const [open, setOpen] = useState(false);
	const [isPressed, setIsPressed] = useState(false);
	const [activeTab, setActiveTab] = useState<
		"controls" | "charging" | "climate"
	>("controls");

	const vehicleSig = useStore((s) =>
		getVehicleSignature(s.entities, entityId, relatedEntityIds),
	);

	const vehicle = useMemo(() => {
		void vehicleSig;
		const entities = useStore.getState().entities ?? {};
		const snap = resolveVehicleSnapshot(entities, entityId, relatedEntityIds);
		const primaryAttrs = (entities[entityId]?.attributes ?? {}) as Record<
			string,
			unknown
		>;
		const lockState = snap.lockEntityId
			? String(entities[snap.lockEntityId]?.state ?? "unknown")
			: typeof primaryAttrs.lock === "string"
				? primaryAttrs.lock
				: snap.locked
					? "locked"
					: "unknown";
		const friendlyName =
			typeof primaryAttrs.friendly_name === "string" &&
			primaryAttrs.friendly_name
				? primaryAttrs.friendly_name
				: undefined;
		return {
			displayName:
				carName ||
				(variant === "cell" && friendlyName
					? cellDisplayName(friendlyName)
					: friendlyName) ||
				"Vehicle",
			lockId: snap.lockEntityId,
			isLocked: snap.locked ?? false,
			lockLabel: lockState,
			soc: snap.batteryPct,
			range: snap.rangeKm,
			odometer: snap.odometerKm,
			isCharging: snap.charging,
			climateId: snap.climateEntityId,
			precondActive: snap.preconditioning,
			hasTireData: snap.tyreBar !== undefined,
			fl: snap.tyreBar?.fl,
			fr: snap.tyreBar?.fr,
			rl: snap.tyreBar?.rl,
			rr: snap.tyreBar?.rr,
		};
	}, [entityId, relatedEntityIds, carName, variant, vehicleSig]);

	const toggleLock = async () => {
		if (!vehicle.lockId) {
			toast.info("No lock entity linked for this vehicle");
			return;
		}
		hapticHeavy();
		try {
			if (vehicle.isLocked) {
				await lockService.unlock({ target: vehicle.lockId as EntityName });
			} else {
				await lockService.lock({ target: vehicle.lockId as EntityName });
			}
			hapticSuccess();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to toggle lock");
		}
	};

	const toggleClimate = async () => {
		if (!vehicle.climateId) {
			toast.info("No climate/preconditioning entity linked");
			return;
		}
		const target = vehicle.climateId as EntityName;
		try {
			if (target.startsWith("climate.")) {
				if (vehicle.precondActive) {
					await climateService.turnOff({ target });
				} else {
					await climateService.turnOn({ target });
				}
			} else {
				await switchService.toggle({ target });
			}
			hapticSuccess();
		} catch (err) {
			toast.error(
				err instanceof Error ? err.message : "Failed to toggle climate",
			);
		}
	};

	const openDialog = () => setOpen(true);

	return (
		<>
			{variant === "cell" ? (
				<motion.div
					whileTap={{ scale: 0.97 }}
					onClick={() => {
						hapticLight();
						openDialog();
					}}
					onContextMenu={(event) => {
						event.preventDefault();
						openDialog();
					}}
					className={cn(
						"relative flex h-full min-h-0 w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[24px] p-4 select-none",
						"bg-zinc-900/40 border border-white/5 ring-1 ring-white/10 ring-inset",
						className,
					)}
				>
					<div className="flex items-start justify-between gap-2">
						<div className="flex min-w-0 items-start gap-2">
							<Car
								className="mt-0.5 h-5 w-5 shrink-0"
								style={{
									color: vehicle.isCharging
										? "#30d158"
										: (vehicle.soc ?? 0) > 20
											? "#3182b7"
											: "#f87171",
								}}
								aria-hidden="true"
							/>
							<span className="line-clamp-2 min-w-0 text-xs font-medium leading-tight text-zinc-400">
								{vehicle.displayName}
							</span>
						</div>
						{vehicle.isLocked ? (
							<Lock
								className="h-4 w-4 shrink-0 text-zinc-500"
								aria-hidden="true"
							/>
						) : (
							<Unlock
								className="h-4 w-4 shrink-0 text-red-400"
								aria-hidden="true"
							/>
						)}
					</div>

					<div className="mt-auto min-h-0 overflow-hidden">
						<div className="text-2xl font-light tracking-tight text-white/90">
							{vehicle.soc !== undefined ? `${Math.round(vehicle.soc)}%` : "—"}
						</div>
						<div className="truncate text-xs font-medium text-zinc-400">
							{vehicle.isCharging
								? "En charge"
								: vehicle.range !== undefined
									? `${Math.round(vehicle.range)} km`
									: "— km"}
						</div>
					</div>
				</motion.div>
			) : (
				<motion.div
					initial={{ opacity: 0, scale: 0.96 }}
					animate={{ opacity: 1, scale: 1 }}
					className={cn("relative h-full col-span-2", className)}
					onMouseDown={() => setIsPressed(true)}
					onMouseUp={() => setIsPressed(false)}
					onMouseLeave={() => setIsPressed(false)}
					onClick={() => {
						if (!isPressed) {
							setOpen(true);
							hapticLight();
						}
					}}
				>
					<AuroraCard
						className={cn(
							"relative flex flex-col justify-between p-5 cursor-pointer overflow-hidden group select-none touch-none",
							"min-h-[180px] rounded-[24px]",
							"bg-zinc-900/40",
							"ring-1 ring-white/10 ring-inset border border-white/5",
							"shadow-xl shadow-black/20",
							isPressed
								? "scale-[0.98]"
								: "hover:bg-zinc-900/50 active:scale-[0.98]",
							"transition-all duration-200",
						)}
					>
						<div className="flex justify-between items-start z-10">
							<div>
								<h3 className="text-lg font-bold text-white">
									{vehicle.displayName}
								</h3>
								<div className="flex items-center gap-1 text-xs text-zinc-400 mt-0.5 capitalize">
									{vehicle.isLocked ? (
										<Lock className="w-3 h-3" />
									) : (
										<Unlock className="w-3 h-3 text-red-400" />
									)}
									<span>{vehicle.lockLabel}</span>
									{vehicle.isCharging && (
										<span className="text-emerald-400">• Charging</span>
									)}
								</div>
							</div>

							<div className="relative w-10 h-10 flex items-center justify-center">
								<svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
									<path
										className="text-white/10"
										d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
										fill="none"
										stroke="currentColor"
										strokeWidth="3"
									/>
									<path
										className={cn(
											"transition-all duration-500",
											(vehicle.soc ?? 0) > 20
												? "text-emerald-500"
												: "text-red-500",
										)}
										strokeDasharray={`${vehicle.soc ?? 0}, 100`}
										d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
										fill="none"
										stroke="currentColor"
										strokeWidth="3"
									/>
								</svg>
								<span className="absolute text-[10px] font-bold text-white">
									{vehicle.soc !== undefined
										? `${Math.round(vehicle.soc)}%`
										: "--"}
								</span>
							</div>
						</div>

						<div className="absolute right-[-20px] bottom-[-20px] w-48 h-32 opacity-50 grayscale group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-500">
							<img
								src={carImage}
								alt={vehicle.displayName}
								className="w-full h-full object-cover"
								style={{
									maskImage:
										"linear-gradient(to top, black 50%, transparent 100%)",
								}}
							/>
						</div>

						<div className="relative z-10 flex gap-4">
							<div className="flex flex-col">
								<span className="text-[10px] text-zinc-500 uppercase tracking-wider font-medium">
									Range
								</span>
								<span className="text-xl font-light text-white">
									{vehicle.range !== undefined
										? Math.round(vehicle.range)
										: "--"}{" "}
									<span className="text-sm text-zinc-500">km</span>
								</span>
							</div>
						</div>
					</AuroraCard>
				</motion.div>
			)}

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[800px] sm:rounded-[32px] p-0 overflow-hidden gap-0 max-h-[90vh] flex flex-col"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>{vehicle.displayName} Control</DialogTitle>
						<DialogDescription>Vehicle Status and Settings</DialogDescription>
					</DialogHeader>

					<div className="relative h-[260px] w-full bg-gradient-to-b from-zinc-800/50 to-zinc-950 border-b border-white/5 overflow-hidden">
						<div className="absolute inset-0 flex items-center justify-center">
							<img
								src={carImage}
								className="w-[82%] max-h-[210px] object-contain"
								alt={vehicle.displayName}
							/>
						</div>

						<div className="absolute top-6 left-6 flex gap-2 z-20">
							<div
								className={cn(
									"px-3 py-1.5 rounded-full border flex items-center gap-2 transition-colors",
									vehicle.isLocked
										? "bg-emerald-500/15 border-emerald-500/25 text-emerald-400"
										: "bg-red-500/15 border-red-500/25 text-red-400",
								)}
							>
								{vehicle.isLocked ? (
									<Lock className="w-3 h-3" />
								) : (
									<Unlock className="w-3 h-3" />
								)}
								<span className="text-xs font-bold uppercase tracking-wider">
									{vehicle.lockLabel}
								</span>
							</div>
							{vehicle.precondActive && (
								<div className="px-3 py-1.5 rounded-full bg-blue-500/15 border border-blue-500/25 text-blue-400 flex items-center gap-2">
									<Fan className="w-3 h-3 animate-spin" />
									<span className="text-xs font-bold uppercase tracking-wider">
										AC ON
									</span>
								</div>
							)}
						</div>

						<div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex bg-zinc-900/90 p-1 rounded-full border border-white/15 z-30">
							{[
								{ id: "controls", icon: Car, label: "Controls" },
								{ id: "charging", icon: Zap, label: "Charge" },
								{ id: "climate", icon: Fan, label: "Climate" },
							].map((tab) => (
								<button
									key={tab.id}
									type="button"
									onClick={() => {
										setActiveTab(tab.id as "controls" | "charging" | "climate");
										hapticLight();
									}}
									className={cn(
										"px-4 py-2 rounded-full flex items-center gap-2 text-xs font-medium transition-colors",
										activeTab === tab.id
											? "bg-white text-black"
											: "text-zinc-400 hover:text-white hover:bg-white/10",
									)}
								>
									<tab.icon className="w-3 h-3" />
									{tab.label}
								</button>
							))}
						</div>
					</div>

					<div className="flex-1 bg-zinc-950/60 p-6 overflow-y-auto min-h-[260px] [contain:content] will-change-[scroll-position]">
						{activeTab === "controls" && (
							<div
								className="aurora-fade-panel grid grid-cols-2 md:grid-cols-3 gap-4"
								data-state="open"
							>
								<button
									type="button"
									onClick={() => void toggleLock()}
									className="col-span-2 md:col-span-1 h-32 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/5 flex flex-col items-center justify-center gap-3 group transition-colors"
								>
									<div
										className={cn(
											"w-12 h-12 rounded-full flex items-center justify-center",
											vehicle.isLocked
												? "bg-emerald-500 text-white"
												: "bg-red-500 text-white",
										)}
									>
										{vehicle.isLocked ? (
											<Lock className="w-6 h-6" />
										) : (
											<Unlock className="w-6 h-6" />
										)}
									</div>
									<span className="text-sm font-medium text-zinc-300 group-hover:text-white">
										{vehicle.isLocked ? "Tap to Unlock" : "Tap to Lock"}
									</span>
								</button>

								<div className="col-span-2 p-4 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between">
									<div className="flex items-center gap-3">
										<Gauge className="w-5 h-5 text-zinc-500" />
										<div className="flex flex-col">
											<span className="text-xs text-zinc-500">Odometer</span>
											<span className="text-xl font-mono text-white">
												{vehicle.odometer !== undefined
													? `${vehicle.odometer.toLocaleString()} km`
													: "--"}
											</span>
										</div>
									</div>
									<div className="flex flex-col items-end">
										<span className="text-xs text-zinc-500">Range</span>
										<span className="text-xl font-mono text-white">
											{vehicle.range !== undefined
												? `${vehicle.range} km`
												: "--"}
										</span>
									</div>
								</div>
							</div>
						)}

						{activeTab === "charging" && (
							<div className="aurora-fade-panel space-y-6" data-state="open">
								<div className="flex items-center justify-between p-6 rounded-2xl bg-gradient-to-br from-emerald-900/20 to-zinc-900 border border-emerald-500/20">
									<div>
										<span className="text-emerald-400 font-bold text-sm uppercase tracking-wider mb-1 block">
											Battery Level
										</span>
										<div className="flex items-baseline gap-2">
											<span className="text-5xl font-thin text-white">
												{vehicle.soc !== undefined ? `${vehicle.soc}%` : "--"}
											</span>
											<span className="text-zinc-400">
												{vehicle.range !== undefined
													? `${vehicle.range} km`
													: ""}
											</span>
										</div>
									</div>
									<BatteryCharging className="w-14 h-14 text-emerald-500" />
								</div>
								<p className="text-xs text-zinc-500">
									{vehicle.isCharging
										? "Charging session active in Home Assistant."
										: "Charger disconnected or idle."}
								</p>
							</div>
						)}

						{activeTab === "climate" && (
							<div className="aurora-fade-panel space-y-6" data-state="open">
								<div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/5">
									<div>
										<h3 className="text-base font-medium text-white">
											Preconditioning
										</h3>
										<p className="text-xs text-zinc-500">
											{vehicle.climateId || "No climate entity linked"}
										</p>
									</div>
									<Switch
										disabled={!vehicle.climateId}
										checked={vehicle.precondActive}
										onCheckedChange={() => void toggleClimate()}
									/>
								</div>

								{vehicle.hasTireData && (
									<div className="border-t border-white/5 pt-6">
										<h4 className="text-sm text-zinc-400 mb-4">
											Tire Pressure (kPa)
										</h4>
										<TireWidget
											fl={vehicle.fl}
											fr={vehicle.fr}
											rl={vehicle.rl}
											rr={vehicle.rr}
										/>
									</div>
								)}
							</div>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
};
