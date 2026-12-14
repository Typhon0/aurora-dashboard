// src/components/aurora/SectionCellFrame.tsx
import { Move } from "lucide-react";
import type { ReactNode } from "react";
import type { RoomCellSpec } from "../../lib/cardRegistry";
import { cn } from "../../lib/utils";
import { type CellDragPayload, useSectionEdit } from "./SectionEditContext";

interface Props {
	sectionId: string;
	cellKey: string;
	entityId: string;
	spec?: RoomCellSpec;
	/** Shown in the ghost, the quick menu and the accessible name. */
	label: string;
	children: ReactNode;
}

/**
 * One editable section tile: the card, made untouchable, under a transparent
 * grab handle. The card keeps its own hit area outside edit mode; here a tap
 * must open the tile menu instead of toggling the light underneath, and a drag
 * must never reach the room grid as a section drag.
 */
export function SectionCellFrame({
	sectionId,
	cellKey,
	entityId,
	spec,
	label,
	children,
}: Props) {
	const editCtx = useSectionEdit();
	const isSource =
		editCtx.activeSectionId === sectionId && editCtx.activeCellKey === cellKey;
	const isTarget =
		editCtx.hoverTargetSectionId === sectionId &&
		editCtx.hoverTargetCellKey === cellKey;
	const payload: CellDragPayload = {
		sectionId,
		cellKey,
		entityId,
		spec,
		label,
	};

	return (
		<div
			data-section-cell-section={sectionId}
			data-section-cell-key={cellKey}
			className={cn(
				"nodrag relative h-full min-h-0 rounded-2xl",
				isSource && "opacity-30",
				isTarget && "ring-2 ring-blue-400 bg-blue-500/20",
			)}
		>
			<div className="pointer-events-none h-full min-h-0">{children}</div>
			<div
				role="button"
				tabIndex={0}
				aria-label={`Déplacer ${label}`}
				onPointerDown={(event) => editCtx.onCellPointerDown?.(payload, event)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" && event.key !== " ") return;
					event.preventDefault();
					editCtx.onCellActivate?.(payload);
				}}
				className="group nodrag absolute inset-0 z-20 cursor-grab touch-none rounded-2xl ring-1 ring-white/15 ring-inset transition-colors hover:ring-blue-400/70 focus-visible:ring-2 focus-visible:ring-blue-400 active:cursor-grabbing"
			>
				<span
					aria-hidden="true"
					className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-zinc-800/95 text-white/85 shadow-lg transition-colors group-hover:border-blue-400/70 group-hover:bg-blue-500/90 group-hover:text-white"
				>
					<Move className="h-3.5 w-3.5" />
				</span>
			</div>
		</div>
	);
}
