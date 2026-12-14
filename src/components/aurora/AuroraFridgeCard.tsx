import { type EntityName, useEntity, useService } from "@hakit/core";
import { Leaf, Refrigerator, Snowflake, Thermometer } from "lucide-react";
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

interface AuroraFridgeCardProps {
	/** Probe, door contact or eco switch: the card detects which one it is. */
	entityId: EntityName;
	doorEntityId?: EntityName;
	ecoSwitchEntityId?: EntityName;
	temperatureEntityId?: EntityName;
	titleOverride?: string;
	className?: string;
}

const NONE = "__none__";

const DOOR_STATES = new Set(["on", "open", "opened", "true", "detected"]);
const ECO_STATES = new Set(["on", "true", "eco", "auto"]);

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

/**
 * A cold appliance (fridge, freezer, wine cellar): one probe, an optional door
 * contact and an optional eco mode. Any of the three can be the primary entity,
 * and a missing partner only removes a line, never the card.
 */
export function AuroraFridgeCard({
	entityId,
	doorEntityId,
	ecoSwitchEntityId,
	temperatureEntityId,
	titleOverride,
	className,
}: AuroraFridgeCardProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const doorEntity = useEntity(
		(doorEntityId ?? `${NONE}.binary_sensor`) as EntityName,
		{
			returnNullIfNotFound: true,
		},
	);
	const ecoEntity = useEntity(
		(ecoSwitchEntityId ?? `${NONE}.switch`) as EntityName,
		{
			returnNullIfNotFound: true,
		},
	);
	const extraTemperature = useEntity(
		(temperatureEntityId ?? `${NONE}.sensor`) as EntityName,
		{ returnNullIfNotFound: true },
	);
	const switches = useService("switch");
	const inputBooleans = useService("input_boolean");

	const [open, setOpen] = useState(false);

	const attributes = (entity?.attributes ?? {}) as Record<string, unknown>;
	const domain = entityId.split(".")[0] ?? "";
	const deviceClass = String(attributes.device_class ?? "");

	const primaryIsDoor =
		domain === "binary_sensor" &&
		(deviceClass === "door" || deviceClass === "opening");
	const primaryIsSwitch = domain === "switch" || domain === "input_boolean";
	const primaryIsTemperature =
		domain === "sensor" &&
		(deviceClass === "temperature" || asNumber(entity?.state) !== undefined);

	const door = doorEntity ?? (primaryIsDoor ? entity : undefined);
	const eco = ecoEntity ?? (primaryIsSwitch ? entity : undefined);
	const probe = extraTemperature ?? (primaryIsTemperature ? entity : undefined);

	const temperature = useMemo(() => {
		const fromProbe = asNumber(probe?.state);
		if (fromProbe !== undefined) return fromProbe;
		return asNumber(attributes.current_temperature);
	}, [probe?.state, attributes.current_temperature]);

	const unit =
		(typeof probe?.attributes.unit_of_measurement === "string" &&
			probe.attributes.unit_of_measurement) ||
		(typeof attributes.unit_of_measurement === "string" &&
			attributes.unit_of_measurement) ||
		"°C";

	const doorOpen = door
		? DOOR_STATES.has(String(door.state).trim().toLowerCase())
		: false;
	const isEco = eco
		? ECO_STATES.has(String(eco.state).trim().toLowerCase())
		: false;

	const status = doorOpen
		? "Porte ouverte !"
		: isEco
			? "Mode Éco"
			: door
				? "Fermé • Normal"
				: "Normal";

	const accent = doorOpen ? "#ff453a" : isEco ? "#30d158" : "#3182b7";

	const toggleEco = async () => {
		if (!eco) return;
		haptic(10);
		try {
			const target = eco.entity_id as EntityName;
			if (target.startsWith("input_boolean.")) {
				await inputBooleans.toggle({ target });
				return;
			}
			await switches.toggle({ target });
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
				onContextMenu={(e) => {
					e.preventDefault();
					setOpen(true);
				}}
				className={cn(
					"relative flex h-full min-h-0 w-full cursor-pointer flex-col justify-between overflow-hidden p-4 select-none",
					"rounded-[24px] bg-zinc-900/40",
					"border border-white/5 ring-1 ring-white/10 ring-inset",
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
						{isEco ? (
							<Leaf
								className="mt-0.5 h-5 w-5 shrink-0"
								style={{ color: accent }}
								aria-hidden="true"
							/>
						) : doorOpen ? (
							<Snowflake
								className="mt-0.5 h-5 w-5 shrink-0"
								style={{ color: accent }}
								aria-hidden="true"
							/>
						) : (
							<Refrigerator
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
					<Thermometer
						className="h-4 w-4 shrink-0 text-zinc-600"
						aria-hidden="true"
					/>
				</div>

				<div className="relative z-10 mt-auto min-h-0 overflow-hidden">
					<div className="text-2xl font-light tracking-tight text-white/90">
						{temperature === undefined
							? "—"
							: `${temperature.toFixed(1)}${unit}`}
					</div>
					<div
						className={cn(
							"truncate text-xs font-medium",
							doorOpen ? "text-rose-400" : "text-zinc-400",
						)}
					>
						{status}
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
							{status}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 px-6 pb-8">
						<div className="grid grid-cols-2 gap-3">
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									Température
								</div>
								<div className="mt-1 text-sm font-semibold text-white">
									{temperature === undefined
										? "—"
										: `${temperature.toFixed(1)}${unit}`}
								</div>
							</div>
							<div className="rounded-2xl border border-white/5 bg-white/5 p-4">
								<div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">
									Porte
								</div>
								<div className="mt-1 text-sm font-semibold text-white">
									{door ? (doorOpen ? "Ouverte" : "Fermée") : "—"}
								</div>
							</div>
						</div>

						{eco && (
							<button
								type="button"
								onClick={() => void toggleEco()}
								className={cn(
									"w-full rounded-2xl border py-4 text-sm font-semibold transition-all active:scale-95",
									isEco
										? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
										: "border-white/10 bg-white/5 text-white hover:bg-white/10",
								)}
							>
								{isEco ? "Mode Éco activé" : "Activer le mode Éco"}
							</button>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
