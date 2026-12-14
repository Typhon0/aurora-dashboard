import { type EntityName, useEntity, useService } from "@hakit/core";
import { BatteryCharging, Minus, PlugZap, Plus, Zap } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useLongPress } from "../../hooks/useLongPress";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";

interface AuroraEvChargerCardProps {
	entityId: EntityName;
	/** Power reading of the session; any `W`/`kW` unit is normalised. */
	powerEntityId?: EntityName;
	/**
	 * Reading that names the station's state. A station whose own cell fell back
	 * to a meter — `..._added_energy` — still says "Prêt" or "En charge".
	 */
	statusEntityId?: EntityName;
	/** `switch` or `button` that pauses/resumes the session. */
	toggleEntityId?: EntityName;
	/** `number` holding the current limit, in amperes. */
	currentLimitEntityId?: EntityName;
	titleOverride?: string;
	className?: string;
}

/** Home Assistant EVSE states, in the dashboard's own words. */
const STATUS_LABELS: Record<string, string> = {
	ready: "Prêt",
	idle: "Prêt",
	available: "Prêt",
	plugged: "Prêt",
	connected: "Prêt",
	charging: "En charge",
	busy: "En charge",
	charging_paused: "En pause",
	paused: "En pause",
	suspended: "En pause",
	disconnected: "Débranché",
	unplugged: "Débranché",
	none: "Débranché",
	off: "Veille",
	standby: "Veille",
	error: "Erreur",
	fault: "Erreur",
	faulted: "Erreur",
	unavailable: "Hors ligne",
	unknown: "Hors ligne",
};

const CHARGING_STATES = new Set(["charging", "busy"]);

const haptic = (pattern: number | number[]) => {
	if (typeof navigator !== "undefined") navigator.vibrate?.(pattern);
};

const asNumber = (value: unknown): number | undefined => {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
};

/** Everything the card shows about a session, in `kW`. */
export function normalisePower(
	state: string,
	unitOfMeasurement: unknown,
): { value: number; unit: string } | undefined {
	const value = asNumber(state);
	if (value === undefined) return undefined;
	const unit = typeof unitOfMeasurement === "string" ? unitOfMeasurement : "";
	if (/^w$/i.test(unit.trim())) return { value: value / 1000, unit: "kW" };
	if (/^kw$/i.test(unit.trim())) return { value, unit: "kW" };
	return { value, unit: unit || "W" };
}

export function evStatusLabel(state: string): string {
	const key = state.trim().toLowerCase();
	return STATUS_LABELS[key] ?? (key ? key.replace(/_/g, " ") : "Hors ligne");
}

const NONE = "__none__";

/**
 * A charging station of any brand: the state sensor or switch is the primary
 * entity, power and the pause/resume control are optional partners. A long
 * press pauses or resumes, a tap opens the details.
 */
export function AuroraEvChargerCard({
	entityId,
	powerEntityId,
	statusEntityId,
	toggleEntityId,
	currentLimitEntityId,
	titleOverride,
	className,
}: AuroraEvChargerCardProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const statusEntity = useEntity(
		(statusEntityId ?? `${NONE}.sensor`) as EntityName,
		{
			returnNullIfNotFound: true,
		},
	);
	const powerEntity = useEntity(
		(powerEntityId ?? `${NONE}.sensor`) as EntityName,
		{
			returnNullIfNotFound: true,
		},
	);
	const limitEntity = useEntity(
		(currentLimitEntityId ?? `${NONE}.number`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const switches = useService("switch");
	const buttons = useService("button");
	const numbers = useService("number");

	const [open, setOpen] = useState(false);

	const attributes = (entity?.attributes ?? {}) as Record<string, unknown>;
	// The state reading wins over the meter the cell may have fallen back to.
	const stateEntity = statusEntity ?? entity;
	const state = String(stateEntity?.state ?? "");
	const label = evStatusLabel(state);
	const isCharging = CHARGING_STATES.has(state.trim().toLowerCase());
	const isOffline = !stateEntity || /unavailable|unknown/i.test(state);

	const power = useMemo(
		() =>
			normalisePower(
				String(powerEntity?.state ?? ""),
				powerEntity?.attributes.unit_of_measurement,
			),
		[powerEntity?.state, powerEntity?.attributes.unit_of_measurement],
	);

	const limit = asNumber(limitEntity?.state);
	const limitStep = asNumber(limitEntity?.attributes.step) ?? 1;
	const limitMin = asNumber(limitEntity?.attributes.min) ?? 6;
	const limitMax = asNumber(limitEntity?.attributes.max) ?? 32;

	const accent = isOffline ? "#71717a" : isCharging ? "#30d158" : "#3182b7";

	const toggleSession = async () => {
		if (!toggleEntityId) {
			toast.info("Aucune commande liée à cette borne");
			return;
		}
		haptic([10, 30, 10]);
		try {
			if (toggleEntityId.startsWith("button.")) {
				await buttons.press({ target: toggleEntityId });
				return;
			}
			if (toggleEntityId.startsWith("switch.")) {
				await switches.toggle({ target: toggleEntityId });
				return;
			}
			toast.info("Commande non prise en charge");
		} catch {
			toast.error("Commande refusée par la borne");
		}
	};

	const { pressed, handlers } = useLongPress({
		onTap: () => setOpen(true),
		onLongPress: () => void toggleSession(),
	});

	const writeLimit = async (value: number) => {
		if (!currentLimitEntityId) return;
		const clamped = Math.min(limitMax, Math.max(limitMin, value));
		haptic(10);
		try {
			await numbers.setValue({
				target: currentLimitEntityId,
				serviceData: { value: String(clamped) },
			});
		} catch {
			toast.error("Limite non appliquée");
		}
	};

	return (
		<>
			<motion.div
				{...handlers}
				animate={{ scale: pressed ? 0.97 : 1 }}
				onContextMenu={(event) => {
					event.preventDefault();
					setOpen(true);
				}}
				className={cn(
					"relative flex h-full min-h-0 w-full cursor-pointer touch-none flex-col justify-between overflow-hidden p-4 select-none",
					"rounded-[24px] bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"transition-colors duration-300",
					className,
				)}
			>
				<div
					className="pointer-events-none absolute inset-0"
					style={{
						background: `radial-gradient(circle at 50% 120%, ${accent}22 0%, transparent 70%)`,
					}}
				/>

				<div className="relative z-10 flex items-start justify-between gap-2">
					<div className="flex min-w-0 items-start gap-2">
						{isCharging ? (
							<BatteryCharging
								className="mt-0.5 h-5 w-5 shrink-0"
								style={{ color: accent }}
								aria-hidden="true"
							/>
						) : (
							<PlugZap
								className="mt-0.5 h-5 w-5 shrink-0"
								style={{ color: accent }}
								aria-hidden="true"
							/>
						)}
						<span className="line-clamp-2 min-w-0 text-xs font-medium leading-tight text-zinc-400">
							{titleOverride ??
								(typeof attributes.friendly_name === "string"
									? attributes.friendly_name
									: entityId)}
						</span>
					</div>
					<Zap className="h-4 w-4 shrink-0 text-zinc-600" aria-hidden="true" />
				</div>

				<div className="relative z-10 mt-auto min-h-0 overflow-hidden">
					{power ? (
						<div className="flex items-baseline gap-1">
							<span className="text-2xl font-light tracking-tight text-white/90">
								{power.value.toFixed(power.unit === "kW" ? 1 : 0)}
							</span>
							<span className="text-xs font-medium text-zinc-500">
								{power.unit}
							</span>
						</div>
					) : null}
					<div className="truncate text-xs font-medium text-zinc-400">
						{label}
					</div>
				</div>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="gap-0 overflow-hidden rounded-[36px] border border-white/10 bg-[#161618]/95 p-0 text-zinc-100 sm:max-w-[400px]"
				>
					<DialogHeader className="px-6 pt-8 pb-4 text-center">
						<DialogTitle className="text-xl font-semibold tracking-tight">
							{titleOverride ??
								(typeof attributes.friendly_name === "string"
									? attributes.friendly_name
									: entityId)}
						</DialogTitle>
						<DialogDescription className="text-xs text-zinc-500">
							{label}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 px-6 pb-8">
						<div className="grid grid-cols-2 gap-3">
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									Statut
								</div>
								<div className="mt-1 text-sm font-semibold text-white">
									{label}
								</div>
							</div>
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									Puissance
								</div>
								<div className="mt-1 text-sm font-semibold text-white">
									{power
										? `${power.value.toFixed(power.unit === "kW" ? 1 : 0)} ${power.unit}`
										: "—"}
								</div>
							</div>
						</div>

						{currentLimitEntityId && limit !== undefined && (
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="mb-3 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									<span>Limite de courant</span>
									<span className="text-base font-semibold normal-case tracking-normal text-white">
										{`${limit.toFixed(0)} A`}
									</span>
								</div>
								<div className="grid grid-cols-2 gap-3">
									<button
										type="button"
										aria-label="Diminuer la limite"
										onClick={() => void writeLimit(limit - limitStep)}
										className="flex h-12 items-center justify-center rounded-xl border border-white/5 bg-zinc-800 text-zinc-300 transition-all active:scale-95 hover:bg-zinc-700"
									>
										<Minus className="h-5 w-5" />
									</button>
									<button
										type="button"
										aria-label="Augmenter la limite"
										onClick={() => void writeLimit(limit + limitStep)}
										className="flex h-12 items-center justify-center rounded-xl border border-white/5 bg-zinc-800 text-zinc-300 transition-all active:scale-95 hover:bg-zinc-700"
									>
										<Plus className="h-5 w-5" />
									</button>
								</div>
							</div>
						)}

						{toggleEntityId && (
							<button
								type="button"
								onClick={() => void toggleSession()}
								className="w-full rounded-2xl border border-white/10 bg-white/5 py-4 text-sm font-semibold text-white transition-all active:scale-95 hover:bg-white/10"
							>
								{isCharging ? "Pause" : "Reprendre"}
							</button>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
