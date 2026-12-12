import type { EntityName } from "@hakit/core";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { TileGrid } from "./primitives/Tile";
import { RoomTile } from "./RoomTile";

/**
 * The detail behind a room header: the same tiles, larger, plus the status the
 * header only summarises.
 */
export function AuroraRoomSheet({
	open,
	onOpenChange,
	title,
	subtitle,
	status,
	entityIds,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	subtitle?: string;
	status?: string;
	entityIds: EntityName[];
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				onOpenAutoFocus={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => event.preventDefault()}
				className="max-h-[85vh] gap-0 overflow-y-auto rounded-[28px] border border-white/10 bg-zinc-900/95 p-6 ring-1 ring-white/10 ring-inset sm:max-w-[560px]"
			>
				<DialogHeader className="mb-4 text-left">
					<DialogTitle className="text-lg font-bold text-white">
						{title}
					</DialogTitle>
					<DialogDescription className="text-[11px] text-white/40">
						{subtitle ?? "Room detail"}
					</DialogDescription>
				</DialogHeader>

				{status ? (
					<p className="mb-4 rounded-xl bg-white/5 px-3 py-2 text-[11px] font-medium text-amber-200/80 ring-1 ring-white/10 ring-inset">
						{status}
					</p>
				) : null}

				<TileGrid>
					{entityIds.map((id) => (
						<RoomTile key={id} entityId={id} />
					))}
				</TileGrid>
			</DialogContent>
		</Dialog>
	);
}
