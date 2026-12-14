import type { EntityName } from "@hakit/core";
import { Settings2 } from "lucide-react";
import { useMemo } from "react";
import type { RoomCellSpec } from "../../lib/cardRegistry";
import { RoomEntityCell } from "../../lib/domainCards";
import { resolveRoomCells } from "../../lib/roomCellSpecs";
import { resolveTemperaturePairs } from "../../lib/roomPairs";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { TileGrid } from "./primitives/Tile";
import type { TileMetricStyle } from "./RoomTile";

/**
 * The detail behind a room header: the same tiles, larger, plus the status the
 * header only summarises and every entity the card had to leave out.
 */
export function AuroraRoomSheet({
	open,
	onOpenChange,
	title,
	subtitle,
	status,
	entityIds,
	metricStyle = "ring",
	roomKey,
	cellSpecs,
	onEditSection,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	subtitle?: string;
	status?: string;
	entityIds: EntityName[];
	metricStyle?: TileMetricStyle;
	roomKey?: string;
	cellSpecs?: Record<string, RoomCellSpec>;
	onEditSection?: () => void;
}) {
	const pairs = useMemo(() => resolveTemperaturePairs(entityIds), [entityIds]);
	const cells = useMemo(() => {
		const specs =
			cellSpecs && Object.keys(cellSpecs).length > 0
				? resolveRoomCells(roomKey, entityIds, {}, cellSpecs)
				: roomKey
					? resolveRoomCells(roomKey, entityIds)
					: undefined;
		if (specs) {
			// A shortcut opens this very sheet: it has no place inside it.
			return specs
				.filter((spec) => spec.kind !== "shortcut")
				.map((spec) => ({
					key: spec.cellId ?? spec.entityId,
					id: spec.entityId as EntityName,
					spec,
				}));
		}
		return entityIds.map((id) => ({
			key: id,
			id,
			spec: undefined as RoomCellSpec | undefined,
		}));
	}, [cellSpecs, entityIds, roomKey]);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				onOpenAutoFocus={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => event.preventDefault()}
				className="w-[calc(100vw-1.5rem)] max-h-[85vh] gap-0 overflow-y-auto rounded-[28px] border border-white/10 bg-zinc-900/95 p-4 sm:p-6 ring-1 ring-white/10 ring-inset sm:max-w-[560px]"
			>
				<DialogHeader className="mb-4 flex flex-row items-start justify-between gap-3 text-left">
					<div className="min-w-0">
						<DialogTitle className="text-lg font-bold text-white">
							{title}
						</DialogTitle>
						<DialogDescription className="text-[11px] text-white/40">
							{subtitle ?? "Room detail"}
						</DialogDescription>
					</div>
					{onEditSection ? (
						<button
							type="button"
							aria-label="Configurer la section"
							onClick={() => {
								onOpenChange(false);
								onEditSection();
							}}
							className="shrink-0 rounded-full p-2 text-white/40 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
						>
							<Settings2 className="h-4 w-4" aria-hidden="true" />
						</button>
					) : null}
				</DialogHeader>

				{status ? (
					<p className="mb-4 rounded-xl bg-white/5 px-3 py-2 text-[11px] font-medium text-amber-200/80 ring-1 ring-white/10 ring-inset">
						{status}
					</p>
				) : null}

				<TileGrid className="auto-rows-[220px]">
					{cells.map((cell) => (
						<RoomEntityCell
							key={cell.key}
							entityId={cell.id}
							metricStyle={metricStyle}
							pairedTempEntityId={pairs.get(cell.id) as EntityName | undefined}
							spec={cell.spec}
						/>
					))}
				</TileGrid>
			</DialogContent>
		</Dialog>
	);
}
