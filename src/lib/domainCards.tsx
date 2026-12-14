import { type EntityName, useEntity } from "@hakit/core";
import { ChevronRight } from "lucide-react";
import { memo, type ReactNode, useRef } from "react";
import { AuroraBinarySensorCard } from "../components/aurora/AuroraBinarySensorCard";
import { AuroraCarCard } from "../components/aurora/AuroraCarCard";
import { AuroraClimateCard } from "../components/aurora/AuroraClimateCard";
import { AuroraCoverCard } from "../components/aurora/AuroraCoverCard";
import { AuroraEvChargerCard } from "../components/aurora/AuroraEvChargerCard";
import { AuroraFanCard } from "../components/aurora/AuroraFanCard";
import { AuroraFridgeCard } from "../components/aurora/AuroraFridgeCard";
import { AuroraLightCard } from "../components/aurora/AuroraLightCard";
import { AuroraLockCard } from "../components/aurora/AuroraLockCard";
import { AuroraMediaPlayerCard } from "../components/aurora/AuroraMediaPlayerCard";
import { AuroraNestHubCard } from "../components/aurora/AuroraNestHubCard";
import { AuroraNumberCard } from "../components/aurora/AuroraNumberCard";
import { AuroraPersonCard } from "../components/aurora/AuroraPersonCard";
import { AuroraSceneCard } from "../components/aurora/AuroraSceneCard";
import { AuroraSelectCard } from "../components/aurora/AuroraSelectCard";
import { AuroraSensorCard } from "../components/aurora/AuroraSensorCard";
import { AuroraSwitchCard } from "../components/aurora/AuroraSwitchCard";
import { AuroraTimerCard } from "../components/aurora/AuroraTimerCard";
import { AuroraTriggerCard } from "../components/aurora/AuroraTriggerCard";
import { AuroraVacuumCard } from "../components/aurora/AuroraVacuumCard";
import { AuroraWaterHeaterCard } from "../components/aurora/AuroraWaterHeaterCard";
import { AuroraErrorBoundary } from "../components/aurora/base/AuroraErrorBoundary";
import { RoomTile, type TileMetricStyle } from "../components/aurora/RoomTile";
import type { RoomCellSpec } from "./cardRegistry";

/**
 * One entity's card, sized for a room cell. `titleOverride` is the label a
 * dropped standalone card carried, so a renamed card keeps its name inside
 * the section; domains whose card has no title keep the two-argument form.
 */
export type DomainCardRenderer = (
	entityId: EntityName,
	friendlyName: string,
	titleOverride?: string,
) => ReactNode;

/**
 * The room vocabulary: one card per domain, keyed by the entity's domain.
 * Domains absent here (`person`, `water_heater`, unknown) are drawn by
 * `RoomEntityCell` from a resolved cell spec, or keep the `RoomTile` fallback.
 */
export const DOMAIN_CARD_MAP: Readonly<Record<string, DomainCardRenderer>> = {
	binary_sensor: (entityId, _friendlyName, titleOverride) => (
		<AuroraBinarySensorCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	climate: (entityId, _friendlyName, titleOverride) => (
		<AuroraClimateCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	cover: (entityId, _friendlyName, titleOverride) => (
		<AuroraCoverCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	fan: (entityId) => <AuroraFanCard entityId={entityId} className="h-full" />,
	light: (entityId, _friendlyName, titleOverride) => (
		<AuroraLightCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	lock: (entityId, _friendlyName, titleOverride) => (
		<AuroraLockCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	media_player: (entityId) => (
		<AuroraMediaPlayerCard
			entityId={entityId}
			variant="tile"
			className="h-full"
		/>
	),
	number: (entityId, _friendlyName, titleOverride) => (
		<AuroraNumberCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	scene: (entityId) => (
		<AuroraSceneCard entityId={entityId} className="h-full" />
	),
	// The trigger card drives a script by name, so it needs the entity's own.
	script: (entityId, friendlyName) => (
		<AuroraTriggerCard
			domain="script"
			target={entityId}
			title={friendlyName}
			className="h-full aspect-auto"
		/>
	),
	select: (entityId, _friendlyName, titleOverride) => (
		<AuroraSelectCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full min-h-0"
		/>
	),
	sensor: (entityId, _friendlyName, titleOverride) => (
		<AuroraSensorCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	switch: (entityId, _friendlyName, titleOverride) => (
		<AuroraSwitchCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	timer: (entityId, _friendlyName, titleOverride) => (
		<AuroraTimerCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
	vacuum: (entityId, _friendlyName, titleOverride) => (
		<AuroraVacuumCard
			entityId={entityId}
			titleOverride={titleOverride}
			className="h-full"
		/>
	),
};

/** The card for this entity's domain, or `null` to keep the tile fallback. */
export function resolveDomainCard(
	entityId: EntityName,
): DomainCardRenderer | null {
	const domain = entityId.split(".")[0] ?? "";
	return DOMAIN_CARD_MAP[domain] ?? null;
}

const asNames = (ids?: string[]): EntityName[] | undefined =>
	ids && ids.length > 0 ? (ids as EntityName[]) : undefined;

const CELL_CLASS = "h-full min-h-0 overflow-hidden rounded-[24px]";

const TRIGGER_DOMAINS = new Set(["script", "scene", "button", "automation"]);

function ShortcutCell({
	label,
	onOpen,
}: {
	label: string;
	onOpen?: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onOpen}
			disabled={!onOpen}
			className={`${CELL_CLASS} flex w-full flex-col justify-between border border-white/5 bg-zinc-900/40 p-4 text-left ring-1 ring-white/10 ring-inset`}
		>
			<ChevronRight className="h-5 w-5 text-zinc-500" aria-hidden="true" />
			<span className="mt-auto min-w-0">
				<span className="block truncate text-sm font-medium text-white/90">
					{label}
				</span>
				<span className="block truncate text-xs font-medium text-zinc-500">
					Tout voir
				</span>
			</span>
		</button>
	);
}

/**
 * A cell that owns more than one entity of one appliance: boiler, EVSE, car,
 * cold appliance, person, light group. Every secondary id is optional, so a
 * home that only exposes the primary entity still gets the card.
 */
function renderSpecCard(
	spec: RoomCellSpec,
	entityId: EntityName,
	onOpenSheet?: () => void,
): ReactNode | null {
	switch (spec.kind) {
		case "water_heater":
			return (
				<AuroraWaterHeaterCard
					entityId={entityId}
					temperatureSensorId={spec.temperatureSensorId as EntityName}
					chargingBinaryId={spec.chargingBinaryId as EntityName}
					targetNumberId={spec.targetNumberId as EntityName}
					titleOverride={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "ev_charger":
			return (
				<AuroraEvChargerCard
					entityId={entityId}
					powerEntityId={spec.powerEntityId as EntityName}
					statusEntityId={spec.statusEntityId as EntityName}
					toggleEntityId={spec.toggleEntityId as EntityName}
					currentLimitEntityId={spec.currentLimitEntityId as EntityName}
					titleOverride={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "vehicle_cell":
			return (
				<AuroraCarCard
					variant="cell"
					entityId={entityId}
					relatedEntityIds={asNames(spec.secondaryEntityIds)}
					carName={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "fridge":
			return (
				<AuroraFridgeCard
					entityId={entityId}
					doorEntityId={spec.doorEntityId as EntityName}
					ecoSwitchEntityId={spec.ecoSwitchEntityId as EntityName}
					titleOverride={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "nest_hub":
			return (
				<AuroraNestHubCard
					entityId={entityId}
					mediaPlayerEntityId={spec.mediaPlayerEntityId as EntityName}
					timersEntityId={spec.timersEntityId as EntityName}
					alarmsEntityId={spec.alarmsEntityId as EntityName}
					alarmVolumeEntityId={spec.alarmVolumeEntityId as EntityName}
					dndSwitchEntityId={spec.dndSwitchEntityId as EntityName}
					rebootButtonEntityId={spec.rebootButtonEntityId as EntityName}
					titleOverride={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "person":
			return (
				<AuroraPersonCard
					entityId={entityId}
					lastChangedEntityId={spec.lastChangedEntityId as EntityName}
					trackerEntityId={spec.trackerEntityId as EntityName}
					gender={spec.gender}
					titleOverride={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "group_light":
			return (
				<AuroraLightCard
					entityId={entityId}
					groupEntityIds={asNames(spec.entityIds)}
					titleOverride={spec.labelOverride}
					className={CELL_CLASS}
				/>
			);
		case "shortcut":
			return (
				<ShortcutCell
					label={spec.labelOverride ?? "Tout voir"}
					onOpen={onOpenSheet}
				/>
			);
		default:
			return null;
	}
}

/**
 * A spec of kind `domain` still carries the options the per-domain cards now
 * understand: a schedule, a target to drive, a lock and a leave script.
 */
function renderDomainExtras(
	spec: RoomCellSpec,
	entityId: EntityName,
	friendlyName: string,
): ReactNode | null {
	const domain = entityId.split(".")[0] ?? "";
	if (TRIGGER_DOMAINS.has(domain)) {
		return (
			<AuroraTriggerCard
				domain={domain as "script" | "scene" | "button" | "automation"}
				target={entityId}
				title={friendlyName}
				stateDisplay={spec.stateDisplay}
				disableHoldModal={spec.disableHoldModal}
				className="h-full aspect-auto"
			/>
		);
	}
	if (domain === "sensor") {
		return (
			<AuroraSensorCard
				entityId={entityId}
				scheduleEntityId={spec.scheduleEntityId as EntityName}
				unavailableLabel={spec.unavailableLabel}
				tapTargetEntityId={spec.tapTargetEntityId as EntityName}
				lockEntityId={spec.lockEntityId as EntityName}
				leaveScriptEntityId={spec.leaveScriptEntityId as EntityName}
				titleOverride={spec.labelOverride}
				className="h-full"
			/>
		);
	}
	if (domain === "climate") {
		return (
			<AuroraClimateCard
				entityId={entityId}
				scheduleEntityId={spec.scheduleEntityId as EntityName}
				titleOverride={spec.labelOverride}
				className="h-full"
			/>
		);
	}
	if (domain === "timer") {
		return (
			<AuroraTimerCard
				entityId={entityId}
				startScriptEntityId={spec.startScriptEntityId as EntityName}
				idleLabel={spec.idleLabel}
				lockedHours={spec.lockedHours}
				titleOverride={spec.labelOverride}
				className="h-full"
			/>
		);
	}
	if (domain === "light") {
		return (
			<AuroraLightCard
				entityId={entityId}
				titleOverride={spec.labelOverride}
				className="h-full"
			/>
		);
	}
	return null;
}

export interface RoomEntityCellProps {
	entityId: EntityName;
	/** Passed through to the tile fallback only. */
	metricStyle?: TileMetricStyle;
	/** Temperature entity paired with this one, e.g. the fridge probe. */
	pairedTempEntityId?: EntityName;
	/** The resolved cell: composite card, secondary entities and options. */
	spec?: RoomCellSpec;
	/** Opens the room sheet, for a `shortcut` cell. */
	onOpenSheet?: () => void;
}

/**
 * One room cell. Memoised so an unrelated entity update never repaints the
 * other three cards in the section, and isolated so a card that throws on a
 * malformed entity costs one cell instead of the whole room.
 */
export const RoomEntityCell = memo(function RoomEntityCell({
	entityId,
	metricStyle = "ring",
	pairedTempEntityId,
	spec,
	onOpenSheet,
}: RoomEntityCellProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const renderCard = resolveDomainCard(entityId);
	const cellRef = useRef<HTMLDivElement>(null);

	// The domain cards call `useEntity(entityId)` without a not-found guard.
	if (!entity) return null;

	const friendlyName = String(entity.attributes.friendly_name ?? entityId);
	// Only a `domain` cell carries the dropped card's own title.
	const titleOverride =
		spec?.kind === "domain" ? spec.labelOverride : undefined;
	const specCard = spec ? renderSpecCard(spec, entityId, onOpenSheet) : null;
	const extras =
		spec && !specCard ? renderDomainExtras(spec, entityId, friendlyName) : null;

	if (!specCard && !extras && !renderCard) {
		return (
			<RoomTile
				entityId={entityId}
				metricStyle={metricStyle}
				pairedTempEntityId={pairedTempEntityId}
			/>
		);
	}

	// The domain cards answer a tap, not a key: replay the tap on the card root
	// so a keyboard or switch-control user gets the same action as a finger.
	// A card that handles both pointerup and click fires both, which for a
	// toggle is a no-op and for a dialog is one open.
	const activate = () => {
		const card = cellRef.current?.firstElementChild as HTMLElement | null;
		if (!card) return;
		const EventCtor =
			typeof PointerEvent === "undefined" ? MouseEvent : PointerEvent;
		const fire = (type: string) => {
			card.dispatchEvent(
				new EventCtor(type, { bubbles: true, cancelable: true }),
			);
		};
		fire("pointerdown");
		fire("pointerup");
		card.click();
	};

	return (
		<div
			ref={cellRef}
			role="group"
			tabIndex={0}
			aria-label={friendlyName}
			onKeyDown={(event) => {
				if (event.key !== "Enter" && event.key !== " ") return;
				event.preventDefault();
				activate();
			}}
			className="h-full min-h-0 overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-white/40"
		>
			<AuroraErrorBoundary label={entityId}>
				{specCard ??
					extras ??
					renderCard?.(entityId, friendlyName, titleOverride)}
			</AuroraErrorBoundary>
		</div>
	);
});
