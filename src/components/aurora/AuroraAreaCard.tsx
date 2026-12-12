// src/components/aurora/AuroraAreaCard.tsx
import { type EntityName, useEntity, useService } from "@hakit/core";
import {
	Blinds,
	Bot,
	DoorOpen,
	Droplets,
	Fan,
	Flame,
	Hourglass,
	Lightbulb,
	Lock,
	Palette,
	Play,
	Power,
	SlidersHorizontal,
	Thermometer,
	Tv,
	Users,
	Zap,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Card } from "../ui/card";

interface Props {
	title: string;
	subtitle?: string;
	entityIds: EntityName[];
	className?: string;
}

const ICONS = {
	light: Lightbulb,
	switch: Power,
	climate: Thermometer,
	media_player: Tv,
	cover: Blinds,
	fan: Fan,
	vacuum: Bot,
	person: Users,
	water_heater: Droplets,
	lock: Lock,
	scene: Palette,
	timer: Hourglass,
	number: SlidersHorizontal,
	select: SlidersHorizontal,
	script: Play,
} as const;

function tileIcon(entityId: string, deviceClass: string) {
	const domain = entityId.split(".")[0] ?? "";
	if (domain === "sensor") {
		if (deviceClass === "humidity" || deviceClass === "moisture")
			return Droplets;
		if (deviceClass === "power" || deviceClass === "energy") return Zap;
		return Thermometer;
	}
	if (domain === "binary_sensor") {
		if (deviceClass === "smoke") return Flame;
		if (deviceClass === "door" || deviceClass === "window") return DoorOpen;
		return Zap;
	}
	return ICONS[domain as keyof typeof ICONS] ?? Power;
}

/** Binary sensors read as physical states rather than on/off. */
function describeState(
	state: string,
	deviceClass: string,
	domain: string,
): string {
	if (state === "unavailable") return "Offline";
	if (state === "unknown") return "—";
	if (domain === "script") return state === "on" ? "Running" : "Run";
	if (domain === "scene") return "Activate";
	if (domain === "timer") return state === "active" ? "Running" : "Idle";
	const closedClass =
		deviceClass === "door" ||
		deviceClass === "window" ||
		deviceClass === "garage_door" ||
		deviceClass === "moisture";
	const detectedClass =
		deviceClass === "motion" ||
		deviceClass === "smoke" ||
		deviceClass === "occupancy";
	if (closedClass) return state === "on" ? "Open" : "Closed";
	if (detectedClass) return state === "on" ? "Detected" : "Clear";
	if (state === "on") return "On";
	if (state === "off") return "Off";
	return state;
}

function RoomTile({ entityId }: { entityId: EntityName }) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const service = useService("homeassistant");
	const scenes = useService("scene");
	const scripts = useService("script");

	if (!entity) return null;

	const domain = entityId.split(".")[0] ?? "";
	const deviceClass = String(entity.attributes.device_class ?? "");
	const Icon = tileIcon(entityId, deviceClass);
	const unit = entity.attributes.unit_of_measurement;
	const numeric = Number(entity.state);
	const value =
		typeof unit === "string" && Number.isFinite(numeric)
			? `${Number(numeric.toFixed(1))}${unit}`
			: describeState(entity.state, deviceClass, domain);
	const offline = entity.state === "unavailable" || entity.state === "unknown";
	const active =
		entity.state === "on" ||
		entity.state === "playing" ||
		entity.state === "home" ||
		entity.state === "active" ||
		(domain === "cover" && entity.state === "open");
	const actionable =
		domain === "light" ||
		domain === "switch" ||
		domain === "fan" ||
		domain === "media_player" ||
		domain === "scene" ||
		domain === "script";

	const run = () => {
		if (!actionable) return;
		if (domain === "scene") {
			void scenes.turnOn({ target: entityId }).catch(() => {});
			return;
		}
		if (domain === "script") {
			void scripts.turnOn({ target: entityId }).catch(() => {});
			return;
		}
		void service.toggle({ target: entityId }).catch(() => {});
	};

	return (
		<button
			type="button"
			disabled={!actionable || offline}
			onClick={run}
			className={cn(
				"flex flex-col justify-between gap-2 rounded-2xl p-3 text-left",
				"bg-white/5 ring-1 ring-white/10 ring-inset transition-colors",
				actionable && "hover:bg-white/10 cursor-pointer",
				active && "bg-white/10",
			)}
		>
			<Icon
				className={cn(
					"w-5 h-5 shrink-0",
					active ? "text-amber-300" : "text-zinc-500",
				)}
				aria-hidden="true"
			/>
			<span className="min-w-0">
				<span className="block truncate text-[11px] font-medium text-white/50">
					{entity.attributes.friendly_name || entityId}
				</span>
				<span
					className={cn(
						"block truncate text-sm font-semibold",
						active ? "text-white" : "text-white/70",
					)}
				>
					{value}
				</span>
			</span>
		</button>
	);
}

export function AuroraAreaCard({
	title,
	subtitle,
	entityIds,
	className,
}: Props) {
	return (
		<Card
			className={cn(
				"h-full flex flex-col gap-0 border-0 p-5 overflow-hidden",
				"bg-white/[0.03] backdrop-blur-xl",
				className,
			)}
		>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h3 className="truncate text-lg font-bold text-white tracking-tight">
						{title}
					</h3>
					{subtitle ? (
						<p className="truncate text-[11px] font-medium text-white/40">
							{subtitle}
						</p>
					) : null}
				</div>
			</div>

			{entityIds.length === 0 ? (
				<div className="mt-4 rounded-xl border border-dashed border-white/10 py-6 text-center text-xs italic text-white/40">
					No entities
				</div>
			) : (
				<div className="mt-4 grid grid-cols-2 gap-3">
					{entityIds.map((id) => (
						<RoomTile key={id} entityId={id} />
					))}
				</div>
			)}
		</Card>
	);
}
