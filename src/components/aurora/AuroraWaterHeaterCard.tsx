import { type EntityName, useEntity, useService } from "@hakit/core";
import { Droplets, Minus, Plus, Settings, Thermometer } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";

interface AuroraWaterHeaterCardProps {
	entityId: EntityName;
	/** Probe of the tank; falls back to `current_temperature`. */
	temperatureSensorId?: EntityName;
	/** `binary_sensor` telling whether the tank is heating right now. */
	chargingBinaryId?: EntityName;
	/** `number` holding the setpoint; falls back to `temperature`. */
	targetNumberId?: EntityName;
	titleOverride?: string;
	className?: string;
}

/** States a water heater uses while it is actively heating. */
const HEATING_STATES = new Set([
	"electric",
	"heat_pump",
	"gas",
	"heating",
	"high_demand",
	"performance",
	"on",
	"true",
]);

const WARM_SETPOINT = 50;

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

const NONE = "__none__";

/**
 * A boiler of any brand: the card reads the probe, the charging contact and the
 * setpoint when the home exposes them, and otherwise the water heater's own
 * `current_temperature` / `temperature` attributes.
 */
export function AuroraWaterHeaterCard({
	entityId,
	temperatureSensorId,
	chargingBinaryId,
	targetNumberId,
	titleOverride,
	className,
}: AuroraWaterHeaterCardProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const probe = useEntity(
		(temperatureSensorId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const charging = useEntity(
		(chargingBinaryId ?? `${NONE}.binary_sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const setpoint = useEntity(
		(targetNumberId ?? `${NONE}.number`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const waterHeater = useService("water_heater");
	const numbers = useService("number");

	const [open, setOpen] = useState(false);

	const attributes = (entity?.attributes ?? {}) as Record<string, unknown>;
	const state = String(entity?.state ?? "").toLowerCase();
	const isOffline =
		!entity ||
		state === "" ||
		state === "unavailable" ||
		state === "unknown" ||
		state === "off";

	const temperature = useMemo(() => {
		const fromProbe = asNumber(probe?.state);
		if (fromProbe !== undefined) return fromProbe;
		const fromAttributes = asNumber(attributes.current_temperature);
		if (fromAttributes !== undefined) return fromAttributes;
		return asNumber(entity?.state);
	}, [probe?.state, attributes.current_temperature, entity?.state]);

	const target = useMemo(() => {
		const fromNumber = asNumber(setpoint?.state);
		if (fromNumber !== undefined) return fromNumber;
		return asNumber(attributes.temperature);
	}, [setpoint?.state, attributes.temperature]);

	const unit =
		(typeof probe?.attributes.unit_of_measurement === "string" &&
			probe.attributes.unit_of_measurement) ||
		(typeof attributes.unit_of_measurement === "string" &&
			attributes.unit_of_measurement) ||
		"°C";

	const step = asNumber(attributes.target_temp_step) ?? 0.5;
	const minTemp = asNumber(attributes.min_temp) ?? 30;
	const maxTemp = asNumber(attributes.max_temp) ?? 70;

	const chargingState = String(charging?.state ?? "").toLowerCase();
	// `state` is the operation mode (`electric`, `eco`…), not a heating state.
	// When the integration publishes the live action, that is the only truth.
	const liveAction = String(
		attributes.hvac_action ?? attributes.current_operation ?? "",
	)
		.trim()
		.toLowerCase();
	const isHeating = charging
		? ["on", "true", "detected", "heating"].includes(chargingState)
		: liveAction !== ""
			? liveAction === "heating" || liveAction === "heat_pump"
			: HEATING_STATES.has(state);

	const status = isOffline ? "Veille" : isHeating ? "En chauffe" : "Prêt";
	const accent = isHeating
		? "#ff7a00"
		: target !== undefined && target >= WARM_SETPOINT
			? "#3182b7"
			: "#a1a1aa";
	const temperatureLabel =
		temperature === undefined ? undefined : `${temperature.toFixed(1)}${unit}`;

	const modes = Array.isArray(attributes.operation_list)
		? (attributes.operation_list as string[])
		: [];

	const writeTarget = async (value: number) => {
		const clamped = Math.min(maxTemp, Math.max(minTemp, value));
		haptic(10);
		try {
			if (targetNumberId) {
				await numbers.setValue({
					target: targetNumberId,
					serviceData: { value: String(clamped) },
				});
				return;
			}
			await waterHeater.setTemperature({
				target: entityId,
				serviceData: { temperature: clamped },
			});
		} catch {
			toast.error("Consigne non appliquée");
		}
	};

	const writeMode = async (mode: string) => {
		haptic(10);
		try {
			await waterHeater.setOperationMode({
				target: entityId,
				serviceData: { operation_mode: mode },
			});
		} catch {
			toast.error("Mode non appliqué");
		}
	};

	return (
		<>
			<motion.div
				whileTap={{ scale: 0.97 }}
				onClick={() => {
					haptic(10);
					setOpen(true);
				}}
				onContextMenu={(event) => {
					event.preventDefault();
					setOpen(true);
				}}
				className={cn(
					"relative flex h-full min-h-0 w-full cursor-pointer flex-col justify-between overflow-hidden p-4 select-none",
					"rounded-[24px] bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
					"transition-all duration-500",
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
						<Droplets
							className="mt-0.5 h-5 w-5 shrink-0"
							style={{ color: accent }}
							aria-hidden="true"
						/>
						<span className="line-clamp-2 min-w-0 text-xs font-medium leading-tight text-zinc-400">
							{titleOverride ??
								(typeof attributes.friendly_name === "string"
									? attributes.friendly_name
									: entityId)}
						</span>
					</div>
					<Thermometer
						className="h-4 w-4 shrink-0 text-zinc-600"
						aria-hidden="true"
					/>
				</div>

				<div className="relative z-10 mt-auto min-h-0 overflow-hidden">
					<div className="truncate text-sm font-medium text-white/80">
						{temperatureLabel ? `${status} • ${temperatureLabel}` : status}
					</div>
					{target !== undefined && (
						<div className="mt-0.5 text-[11px] font-medium text-zinc-500">
							{`Consigne ${target.toFixed(1)}${unit}`}
						</div>
					)}
				</div>
			</motion.div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					onOpenAutoFocus={(event) => event.preventDefault()}
					onCloseAutoFocus={(event) => event.preventDefault()}
					className="gap-0 overflow-hidden rounded-[36px] border border-white/10 bg-[#161618]/95 p-0 text-zinc-100 sm:max-w-[400px]"
				>
					<DialogHeader className="px-6 pt-8 pb-2 text-center">
						<DialogTitle className="text-xl font-semibold tracking-tight">
							{titleOverride ??
								(typeof attributes.friendly_name === "string"
									? attributes.friendly_name
									: entityId)}
						</DialogTitle>
						<DialogDescription className="text-xs text-zinc-500">
							{`${status}${temperatureLabel ? ` • ${temperatureLabel}` : ""}`}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-6 px-6 pt-4 pb-8">
						<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
							<div className="mb-3 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-zinc-500">
								<span>Consigne</span>
								<span className="text-base font-semibold normal-case tracking-normal text-white">
									{target === undefined ? "—" : `${target.toFixed(1)}${unit}`}
								</span>
							</div>
							<div className="grid grid-cols-2 gap-3">
								<button
									type="button"
									aria-label="Diminuer la consigne"
									onClick={() => void writeTarget((target ?? minTemp) - step)}
									className="flex h-12 items-center justify-center rounded-xl border border-white/5 bg-zinc-800 text-zinc-300 transition-all active:scale-95 hover:bg-zinc-700"
								>
									<Minus className="h-5 w-5" />
								</button>
								<button
									type="button"
									aria-label="Augmenter la consigne"
									onClick={() => void writeTarget((target ?? minTemp) + step)}
									className="flex h-12 items-center justify-center rounded-xl border border-white/5 bg-zinc-800 text-zinc-300 transition-all active:scale-95 hover:bg-zinc-700"
								>
									<Plus className="h-5 w-5" />
								</button>
							</div>
						</div>

						{modes.length > 0 && (
							<div className="space-y-3">
								<div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									<Settings className="h-3.5 w-3.5" /> Mode
								</div>
								<div className="flex flex-wrap gap-2">
									{modes.map((mode) => {
										const active = attributes.operation_mode === mode;
										return (
											<button
												key={mode}
												type="button"
												onClick={() => void writeMode(mode)}
												className={cn(
													"rounded-full border px-4 py-2 text-xs font-semibold capitalize transition-all",
													active
														? "border-white bg-white text-black"
														: "border-white/5 bg-white/5 text-zinc-400 hover:bg-white/10",
												)}
											>
												{mode.replace(/_/g, " ")}
											</button>
										);
									})}
								</div>
							</div>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
