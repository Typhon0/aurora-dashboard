// src/components/aurora/AuroraAreaCard.tsx
import { type EntityName, useEntity } from "@hakit/core";
import { useMemo, useState } from "react";
import { RoomEntityCell } from "../../lib/domainCards";
import { resolveTemperaturePairs } from "../../lib/roomPairs";
import { describeRoomStatus } from "../../lib/roomStatus";
import { cn } from "../../lib/utils";
import { AuroraRoomSheet } from "./AuroraRoomSheet";
import { SectionHeader } from "./primitives/SectionHeader";
import { TileGrid } from "./primitives/Tile";
import type { TileMetricStyle } from "./RoomTile";

/** A 2×3 card holds four cells; the rest wait in the room sheet. */
const DEFAULT_MAX_VISIBLE_TILES = 4;

interface Props {
	title: string;
	subtitle?: string;
	statusEntityId?: string;
	targetEntityId?: string;
	entityIds: EntityName[];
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

export function AuroraAreaCard({
	title,
	subtitle,
	statusEntityId,
	targetEntityId,
	entityIds,
	metricStyle = "ring",
	maxVisibleTiles = DEFAULT_MAX_VISIBLE_TILES,
	className,
}: Props) {
	const [open, setOpen] = useState(false);
	const status = useRoomStatus(statusEntityId, targetEntityId);
	const pairs = useMemo(() => resolveTemperaturePairs(entityIds), [entityIds]);
	const visibleEntityIds = entityIds.slice(0, Math.max(0, maxVisibleTiles));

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
					title={title}
					subtitle={subtitle}
					status={status || undefined}
					onOpen={entityIds.length > 0 ? () => setOpen(true) : undefined}
				/>

				{visibleEntityIds.length === 0 ? (
					<div className="mt-4 rounded-2xl border border-dashed border-white/10 py-6 text-center text-xs italic text-white/40">
						No entities
					</div>
				) : (
					<div className="mt-4 min-h-0 flex-1">
						<TileGrid className="h-full grid-rows-2">
							{visibleEntityIds.map((id) => (
								<RoomEntityCell
									key={id}
									entityId={id}
									metricStyle={metricStyle}
									pairedTempEntityId={pairs.get(id) as EntityName | undefined}
								/>
							))}
						</TileGrid>
					</div>
				)}
			</section>

			<AuroraRoomSheet
				open={open}
				onOpenChange={setOpen}
				title={title}
				subtitle={subtitle}
				status={status || undefined}
				entityIds={entityIds}
				metricStyle={metricStyle}
			/>
		</>
	);
}
