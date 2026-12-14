// src/components/aurora/AuroraAreaCard.tsx
import { type EntityName, useEntity, useStore } from "@hakit/core";
import { Fragment, useMemo, useState } from "react";
import type { RoomCellSpec } from "../../lib/cardRegistry";
import { RoomEntityCell } from "../../lib/domainCards";
import { resolveRoomCells } from "../../lib/roomCellSpecs";
import { resolveTemperaturePairs } from "../../lib/roomPairs";
import { describeRoomStatus } from "../../lib/roomStatus";
import { cn } from "../../lib/utils";
import { AuroraMediaSection } from "./AuroraMediaSection";
import { AuroraRoomSheet } from "./AuroraRoomSheet";
import { SectionHeader } from "./primitives/SectionHeader";
import { TileGrid } from "./primitives/Tile";
import type { TileMetricStyle } from "./RoomTile";
import { SectionCellFrame } from "./SectionCellFrame";
import { useSectionEdit } from "./SectionEditContext";

/** A 2×3 card holds four cells; the rest wait in the room sheet. */
const DEFAULT_MAX_VISIBLE_TILES = 4;

interface Props {
	title: string;
	subtitle?: string;
	statusEntityId?: string;
	targetEntityId?: string;
	/** Header parts: hiding one leaves the space to the cards. */
	showTitle?: boolean;
	showSubtitle?: boolean;
	showStatus?: boolean;
	/** Opens the section editor; only wired while the dashboard is editable. */
	onEditSection?: () => void;
	entityIds: EntityName[];
	/** Auxiliary entities of the section (media roles, schedules…). */
	relatedEntityIds?: string[];
	/** Room this section belongs to; unlocks the composite cells. */
	roomKey?: string;
	/** Cells resolved ahead of time, e.g. by the dashboard builder. */
	cellSpecs?: Record<string, RoomCellSpec>;
	/** Identity of the section on the wall, so its tiles can be dragged out. */
	sectionId?: string;
	metricStyle?: TileMetricStyle;
	maxVisibleTiles?: number;
	className?: string;
}

/** The heating line: a schedule and the target it drives, when both are linked. */
function useRoomStatus(scheduleId?: string, targetId?: string): string {
	const schedule = useEntity(
		(scheduleId ?? "__none__.schedule") as EntityName,
		{
			returnNullIfNotFound: true,
		},
	);
	const target = useEntity((targetId ?? "__none__.sensor") as EntityName, {
		returnNullIfNotFound: true,
	});

	if (!schedule && !target) return "";
	const unit =
		typeof target?.attributes.unit_of_measurement === "string"
			? target.attributes.unit_of_measurement
			: undefined;
	return describeRoomStatus(schedule?.state ?? "", target?.state ?? "", unit);
}

/** The three media roles of a section, read from the ids the card has. */
export function resolveMediaRoles(ids: readonly string[]): {
	conditionalMediaEntityId?: EntityName;
	nowPlayingEntityId?: EntityName;
	artworkEntityId?: EntityName;
} {
	const conditionalMediaEntityId = ids.find(
		(id) => id.startsWith("select.") && /conditional|m[ée]dia|source/.test(id),
	) as EntityName | undefined;
	const nowPlayingEntityId = ids.find(
		(id) =>
			id.startsWith("sensor.") &&
			/jellyfin|playing|now_playing|lecture/.test(id),
	) as EntityName | undefined;
	const artworkEntityId = ids.find((id) =>
		/artwork|poster|jaquette|media_image/.test(id),
	) as EntityName | undefined;
	return { conditionalMediaEntityId, nowPlayingEntityId, artworkEntityId };
}

interface Cell {
	/** React identity: a shortcut points at an entity but is its own cell. */
	key: string;
	id: EntityName;
	spec?: RoomCellSpec;
}

/** The name a tile drag speaks: the saved label, else the store's own name. */
function cellLabelOf(cell: Cell): string {
	const override = cell.spec?.labelOverride?.trim();
	if (override) return override;
	const name =
		useStore.getState().entities?.[cell.id]?.attributes?.friendly_name;
	if (typeof name === "string" && name.trim()) return name;
	return cell.id.split(".")[1]?.replace(/_/g, " ") ?? cell.id;
}

export function AuroraAreaCard({
	title,
	subtitle,
	statusEntityId,
	targetEntityId,
	showTitle = true,
	showSubtitle = true,
	showStatus = true,
	onEditSection,
	entityIds,
	relatedEntityIds,
	roomKey,
	cellSpecs,
	sectionId,
	metricStyle = "ring",
	maxVisibleTiles = DEFAULT_MAX_VISIBLE_TILES,
	className,
}: Props) {
	const [open, setOpen] = useState(false);
	const editCtx = useSectionEdit();
	// Outside edit mode the cells stay exactly as they were: no wrapper, no
	// overlay, no extra node on the RK3566.
	const editable = editCtx.isEditMode && sectionId !== undefined;
	// A hidden status line must not keep subscribing to the heating entities.
	const status = useRoomStatus(
		showStatus ? statusEntityId : undefined,
		showStatus ? targetEntityId : undefined,
	);
	const pairs = useMemo(() => resolveTemperaturePairs(entityIds), [entityIds]);

	const visibleTitle = showTitle ? title : undefined;
	const visibleSubtitle = showSubtitle ? subtitle : undefined;
	const visibleStatus = showStatus && status ? status : undefined;
	const hasHeader = Boolean(visibleTitle || visibleSubtitle || visibleStatus);

	const resolved = useMemo(() => {
		if (cellSpecs && Object.keys(cellSpecs).length > 0) {
			return resolveRoomCells(roomKey, entityIds, {}, cellSpecs);
		}
		// Saving an old dashboard must not downgrade it: the room key alone is
		// enough to classify each cell, even without its sibling readings.
		if (roomKey) return resolveRoomCells(roomKey, entityIds);
		return undefined;
	}, [cellSpecs, entityIds, roomKey]);

	const cells = useMemo<Cell[]>(() => {
		if (resolved)
			return resolved.map((spec) => ({
				key: spec.cellId ?? spec.entityId,
				id: spec.entityId as EntityName,
				spec,
			}));
		return entityIds.map((id) => ({ key: id, id }));
	}, [resolved, entityIds]);

	const visibleCells = cells.slice(0, Math.max(0, maxVisibleTiles));

	const mediaPlayers = useMemo(
		() => entityIds.filter((id) => id.startsWith("media_player.")),
		[entityIds],
	);
	const mediaRoles = useMemo(
		() => resolveMediaRoles([...(relatedEntityIds ?? []), ...entityIds]),
		[relatedEntityIds, entityIds],
	);

	const renderCell = (cell: Cell) => {
		const node = (
			<RoomEntityCell
				entityId={cell.id}
				metricStyle={metricStyle}
				pairedTempEntityId={pairs.get(cell.id) as EntityName | undefined}
				spec={cell.spec}
				onOpenSheet={
					cell.spec?.kind === "shortcut" ? () => setOpen(true) : undefined
				}
			/>
		);
		if (!editable || !sectionId) {
			return <Fragment key={cell.key}>{node}</Fragment>;
		}
		return (
			<SectionCellFrame
				key={cell.key}
				sectionId={sectionId}
				cellKey={cell.key}
				entityId={cell.id}
				spec={cell.spec}
				label={cellLabelOf(cell)}
			>
				{node}
			</SectionCellFrame>
		);
	};

	return (
		<>
			<section
				aria-label={title}
				className={cn(
					"h-full min-w-0 flex flex-col gap-0",
					// The cards are the only surface: a border, a radius and a pad
					// here would read as one card holding four cards.
					className,
				)}
			>
				<SectionHeader
					title={visibleTitle}
					subtitle={visibleSubtitle}
					status={visibleStatus}
					onOpen={entityIds.length > 0 ? () => setOpen(true) : undefined}
				/>

				{roomKey === "media" ? (
					<div className={cn("min-h-0 flex-1", hasHeader && "mt-4")}>
						<AuroraMediaSection
							entityIds={mediaPlayers}
							conditionalMediaEntityId={mediaRoles.conditionalMediaEntityId}
							nowPlayingEntityId={mediaRoles.nowPlayingEntityId}
							artworkEntityId={mediaRoles.artworkEntityId}
							sectionId={sectionId}
							className="h-full min-h-0"
						/>
					</div>
				) : visibleCells.length === 0 ? (
					<div
						className={cn(
							"rounded-2xl border border-dashed border-white/10 py-6 text-center text-xs italic text-white/40",
							hasHeader && "mt-4",
						)}
					>
						No entities
					</div>
				) : (
					<div className={cn("min-h-0 flex-1", hasHeader && "mt-4")}>
						<TileGrid className="h-full grid-rows-2">
							{visibleCells.map(renderCell)}
						</TileGrid>
					</div>
				)}
			</section>

			<AuroraRoomSheet
				open={open}
				onOpenChange={setOpen}
				title={title}
				subtitle={visibleSubtitle}
				status={visibleStatus}
				onEditSection={onEditSection}
				entityIds={entityIds}
				metricStyle={metricStyle}
				cellSpecs={cellSpecs}
				roomKey={roomKey}
			/>
		</>
	);
}
