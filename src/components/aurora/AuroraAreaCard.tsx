// src/components/aurora/AuroraAreaCard.tsx
import { type EntityName, useEntity } from "@hakit/core";
import { useState } from "react";
import { describeRoomStatus } from "../../lib/roomStatus";
import { cn } from "../../lib/utils";
import { Card } from "../ui/card";
import { AuroraRoomSheet } from "./AuroraRoomSheet";
import { SectionHeader } from "./primitives/SectionHeader";
import { TileGrid } from "./primitives/Tile";
import { RoomTile } from "./RoomTile";

interface Props {
	title: string;
	subtitle?: string;
	statusEntityId?: string;
	targetEntityId?: string;
	entityIds: EntityName[];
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
	className,
}: Props) {
	const [open, setOpen] = useState(false);
	const status = useRoomStatus(statusEntityId, targetEntityId);

	return (
		<>
			<Card
				className={cn(
					"h-full flex flex-col gap-0 border-0 p-5 overflow-hidden",
					"bg-white/[0.03] backdrop-blur-xl",
					className,
				)}
			>
				<SectionHeader
					title={title}
					subtitle={subtitle}
					status={status || undefined}
					onOpen={entityIds.length > 0 ? () => setOpen(true) : undefined}
				/>

				{entityIds.length === 0 ? (
					<div className="mt-4 rounded-xl border border-dashed border-white/10 py-6 text-center text-xs italic text-white/40">
						No entities
					</div>
				) : (
					<div className="mt-4">
						<TileGrid>
							{entityIds.map((id) => (
								<RoomTile key={id} entityId={id} />
							))}
						</TileGrid>
					</div>
				)}
			</Card>

			<AuroraRoomSheet
				open={open}
				onOpenChange={setOpen}
				title={title}
				subtitle={subtitle}
				status={status || undefined}
				entityIds={entityIds}
			/>
		</>
	);
}
