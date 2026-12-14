// src/components/aurora/SectionEditContext.tsx
import { createContext, type ReactNode, useContext } from "react";
import type { RoomCellSpec } from "../../lib/cardRegistry";

/**
 * One section tile on its way to another place. It carries the resolved spec so
 * a drop can rebuild the same composite card without re-reading the store, and
 * the label the ghost and the quick menu show.
 */
export interface CellDragPayload {
	sectionId: string;
	cellKey: string;
	entityId: string;
	spec?: RoomCellSpec;
	label: string;
}

/**
 * The edit-mode wiring of the sections. A dedicated context keeps
 * `MemoizedGridCard` opaque to it: moving the hover highlight never repaints a
 * card, because no card reads the value that changes.
 */
export interface SectionEditContextValue {
	isEditMode: boolean;
	activeSectionId: string | null;
	activeCellKey: string | null;
	hoverTargetCellKey: string | null;
	hoverTargetSectionId: string | null;
	onCellPointerDown?: (
		payload: CellDragPayload,
		event: React.PointerEvent<HTMLElement>,
	) => void;
	/** Enter or Space on a tile: the same quick menu a tap opens. */
	onCellActivate?: (payload: CellDragPayload) => void;
}

/**
 * A section rendered on its own (a test, the demo wall) gets the resting value,
 * so no existing `<AuroraAreaCard>` has to know this context exists.
 */
const DEFAULT_SECTION_EDIT: SectionEditContextValue = {
	isEditMode: false,
	activeSectionId: null,
	activeCellKey: null,
	hoverTargetCellKey: null,
	hoverTargetSectionId: null,
};

const SectionEditContext =
	createContext<SectionEditContextValue>(DEFAULT_SECTION_EDIT);

export function SectionEditProvider({
	children,
	value,
}: {
	children: ReactNode;
	value: SectionEditContextValue;
}) {
	return <SectionEditContext value={value}>{children}</SectionEditContext>;
}

export function useSectionEdit(): SectionEditContextValue {
	return useContext(SectionEditContext);
}
