import { type EntityName, useEntity } from "@hakit/core";
import { memo, type ReactNode, useRef } from "react";
import { AuroraBinarySensorCard } from "../components/aurora/AuroraBinarySensorCard";
import { AuroraClimateCard } from "../components/aurora/AuroraClimateCard";
import { AuroraCoverCard } from "../components/aurora/AuroraCoverCard";
import { AuroraFanCard } from "../components/aurora/AuroraFanCard";
import { AuroraLightCard } from "../components/aurora/AuroraLightCard";
import { AuroraLockCard } from "../components/aurora/AuroraLockCard";
import { AuroraMediaPlayerCard } from "../components/aurora/AuroraMediaPlayerCard";
import { AuroraNumberCard } from "../components/aurora/AuroraNumberCard";
import { AuroraSceneCard } from "../components/aurora/AuroraSceneCard";
import { AuroraSelectCard } from "../components/aurora/AuroraSelectCard";
import { AuroraSensorCard } from "../components/aurora/AuroraSensorCard";
import { AuroraSwitchCard } from "../components/aurora/AuroraSwitchCard";
import { AuroraTimerCard } from "../components/aurora/AuroraTimerCard";
import { AuroraTriggerCard } from "../components/aurora/AuroraTriggerCard";
import { AuroraVacuumCard } from "../components/aurora/AuroraVacuumCard";
import { AuroraErrorBoundary } from "../components/aurora/base/AuroraErrorBoundary";
import { RoomTile, type TileMetricStyle } from "../components/aurora/RoomTile";

/** One entity's card, sized for a room cell. */
export type DomainCardRenderer = (
	entityId: EntityName,
	friendlyName: string,
) => ReactNode;

/**
 * The room vocabulary: one card per domain, keyed by the entity's domain.
 * Domains absent here (`person`, `water_heater`, unknown) keep the `RoomTile`
 * fallback, because they have no card shaped for a single room cell.
 */
export const DOMAIN_CARD_MAP: Readonly<Record<string, DomainCardRenderer>> = {
	binary_sensor: (entityId) => (
		<AuroraBinarySensorCard entityId={entityId} className="h-full" />
	),
	climate: (entityId) => (
		<AuroraClimateCard entityId={entityId} className="h-full" />
	),
	cover: (entityId) => (
		<AuroraCoverCard entityId={entityId} className="h-full" />
	),
	fan: (entityId) => <AuroraFanCard entityId={entityId} className="h-full" />,
	light: (entityId) => (
		<AuroraLightCard entityId={entityId} className="h-full" />
	),
	lock: (entityId) => <AuroraLockCard entityId={entityId} className="h-full" />,
	media_player: (entityId) => (
		<AuroraMediaPlayerCard
			entityId={entityId}
			variant="tile"
			className="h-full"
		/>
	),
	number: (entityId) => (
		<AuroraNumberCard entityId={entityId} className="h-full" />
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
	select: (entityId) => (
		<AuroraSelectCard entityId={entityId} className="h-full min-h-0" />
	),
	sensor: (entityId) => (
		<AuroraSensorCard entityId={entityId} className="h-full" />
	),
	switch: (entityId) => (
		<AuroraSwitchCard entityId={entityId} className="h-full" />
	),
	timer: (entityId) => (
		<AuroraTimerCard entityId={entityId} className="h-full" />
	),
	vacuum: (entityId) => (
		<AuroraVacuumCard entityId={entityId} className="h-full" />
	),
};

/** The card for this entity's domain, or `null` to keep the tile fallback. */
export function resolveDomainCard(
	entityId: EntityName,
): DomainCardRenderer | null {
	const domain = entityId.split(".")[0] ?? "";
	return DOMAIN_CARD_MAP[domain] ?? null;
}

export interface RoomEntityCellProps {
	entityId: EntityName;
	/** Passed through to the tile fallback only. */
	metricStyle?: TileMetricStyle;
	/** Temperature entity paired with this one, e.g. the fridge probe. */
	pairedTempEntityId?: EntityName;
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
}: RoomEntityCellProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const renderCard = resolveDomainCard(entityId);
	const cellRef = useRef<HTMLDivElement>(null);

	// The domain cards call `useEntity(entityId)` without a not-found guard.
	if (!entity) return null;

	if (!renderCard) {
		return (
			<RoomTile
				entityId={entityId}
				metricStyle={metricStyle}
				pairedTempEntityId={pairedTempEntityId}
			/>
		);
	}

	const friendlyName = String(entity.attributes.friendly_name ?? entityId);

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
			className="h-full rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-white/40"
		>
			<AuroraErrorBoundary label={entityId}>
				{renderCard(entityId, friendlyName)}
			</AuroraErrorBoundary>
		</div>
	);
});
