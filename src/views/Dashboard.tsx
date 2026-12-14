import { type EntityName, useStore } from "@hakit/core";
import {
	ArrowUpFromLine,
	BedDouble,
	Briefcase,
	CarFront,
	ChevronDown,
	ChevronUp,
	FolderInput,
	Home,
	LayoutDashboard as LayoutIcon,
	Pencil,
	Settings,
	Sofa,
	Utensils,
	X,
	Zap,
} from "lucide-react";
import {
	lazy,
	memo,
	Suspense,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { AddCardDialog } from "../components/aurora/AddCardDialog";
import { AuroraErrorBoundary } from "../components/aurora/base/AuroraErrorBoundary";
import { DashboardHeaderStatus } from "../components/aurora/DashboardHeaderStatus";
import { EditSectionDialog } from "../components/aurora/EditSectionDialog";
import {
	AuroraActionBarCard,
	AuroraAlarmCard,
	AuroraAreaCard,
	AuroraBinarySensorCard,
	AuroraButtonCard,
	AuroraCalendarCard,
	AuroraCameraCard,
	AuroraCarCard,
	AuroraClimateCard,
	AuroraCoverCard,
	AuroraEntitiesCard,
	AuroraEvChargerCard,
	AuroraFamilyCard,
	AuroraFanCard,
	AuroraFridgeCard,
	AuroraGarbageCollectionCard,
	AuroraGaugeCard,
	AuroraLightCard,
	AuroraLockCard,
	AuroraMediaPlayerCard,
	AuroraNestHubCard,
	AuroraNumberCard,
	AuroraPersonCard,
	AuroraPictureCard,
	AuroraSceneCard,
	AuroraSelectCard,
	AuroraSensorCard,
	AuroraStatusListCard,
	AuroraSwitchCard,
	AuroraTimeCard,
	AuroraTimerCard,
	AuroraTriggerCard,
	AuroraVacuumCard,
	AuroraWaterHeaterCard,
	AuroraWeatherCard,
} from "../components/aurora/registry";
import {
	type CellDragPayload,
	type SectionEditContextValue,
	SectionEditProvider,
} from "../components/aurora/SectionEditContext";

// Full-screen views carry three.js and energy charting: keep them out of the entry chunk.
const AuroraCarView = lazy(() =>
	import("../components/aurora/AuroraCarView").then((m) => ({
		default: m.AuroraCarView,
	})),
);
const AuroraEnergyView = lazy(() =>
	import("../components/aurora/AuroraEnergyView").then((m) => ({
		default: m.AuroraEnergyView,
	})),
);

import { useUser } from "@hakit/core";
import { AnimatePresence, motion } from "motion/react";
import type { Compactor, EventCallback } from "react-grid-layout";
import {
	getBreakpointFromWidth,
	ResponsiveGridLayout,
	verticalCompactor,
} from "react-grid-layout";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../components/ui/dialog";
import { useContainerWidth } from "../hooks/useContainerWidth";
import { useEntitiesByDomain } from "../hooks/useEntitiesByDomain";
import type { CardConfig } from "../lib/cardRegistry";
import { buildFirstRunDashboard } from "../lib/dashboardBuilder";
import {
	addCardToDashboard,
	applySectionVisibilityToAll,
	buildResponsiveLayouts,
	canDropCardIntoSection,
	DASHBOARD_BREAKPOINTS,
	DASHBOARD_COLS,
	DASHBOARD_GRID_METRICS,
	type DashboardState,
	extractCardFromSection,
	type LayoutMode,
	loadDashboard,
	loadLayoutMode,
	moveCardIntoSection,
	moveSectionCellToSection,
	removeCardFromDashboard,
	reorderSectionCells,
	resetDashboardLayout,
	roomKeyForCard,
	type SectionCardPatch,
	saveDashboard,
	saveLayoutMode,
	updateCardInDashboard,
	updateDashboardLayout,
} from "../lib/dashboardStorage";
import { greetingFor } from "../lib/greeting";
import { resolveRoomCells, specForStandaloneCard } from "../lib/roomCellSpecs";
import { matchesSidebarRoom } from "../lib/rooms";
import { cn } from "../lib/utils";
import {
	breakpointForWidth,
	classifyCardZone,
	planZones,
} from "../lib/zoneLayout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

/**
 * While a standalone card is being dragged over the grid, items may overlap:
 * pushing the section out from under the pointer would move the drop target
 * away mid-gesture. The drag position itself is never saved.
 */
const SECTION_DROP_COMPACTOR: Compactor = {
	type: verticalCompactor.type,
	allowOverlap: true,
	preventCollision: false,
	compact: (layout) => layout,
};

/** The pointer of a mouse, pointer or touch release, in viewport pixels. */
function extractPointerPoint(
	event: Event | undefined,
	node: HTMLElement | null,
): { x: number; y: number } {
	const source = event as
		| (MouseEvent & { touches?: TouchList; changedTouches?: TouchList })
		| undefined;
	let clientX =
		typeof source?.clientX === "number" ? source.clientX : undefined;
	let clientY =
		typeof source?.clientY === "number" ? source.clientY : undefined;
	const touch = source?.touches?.[0] ?? source?.changedTouches?.[0];
	if ((clientX === undefined || clientY === undefined) && touch) {
		clientX = touch.clientX;
		clientY = touch.clientY;
	}
	if (
		clientX === undefined ||
		clientY === undefined ||
		(clientX === 0 && clientY === 0)
	) {
		const rect = node?.getBoundingClientRect();
		if (rect) {
			return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
		}
	}
	return { x: clientX ?? 0, y: clientY ?? 0 };
}

/** The section whose rectangle contains the pointer, never the dragged one. */
function findDropTargetSection(
	clientX: number,
	clientY: number,
	excludeId: string | null,
	root: HTMLElement | null,
): string | null {
	const scope: ParentNode = root ?? document;
	for (const node of scope.querySelectorAll<HTMLElement>("[data-section-id]")) {
		const sectionId = node.dataset.sectionId;
		if (!sectionId || sectionId === excludeId) continue;
		const rect = node.getBoundingClientRect();
		if (
			clientX >= rect.left &&
			clientX <= rect.right &&
			clientY >= rect.top &&
			clientY <= rect.bottom
		) {
			return sectionId;
		}
	}
	return null;
}

/** Distance a press on a section tile must travel to become a drag. */
const CELL_DRAG_THRESHOLD = 8;

type CellDropMode = "extract" | "reorder" | "move-section" | "cancel";

interface CellDropTarget {
	mode: CellDropMode;
	targetSectionId: string | null;
	targetCellKey: string | null;
}

/** A pointer press on a section tile, from the press to the release. */
interface CellDragSession {
	payload: CellDragPayload;
	startX: number;
	startY: number;
	lastX: number;
	lastY: number;
	grabOffsetX: number;
	grabOffsetY: number;
	/** False until the press has travelled `CELL_DRAG_THRESHOLD`. */
	active: boolean;
	drop: CellDropTarget;
}

const NO_CELL_DROP: CellDropTarget = {
	mode: "cancel",
	targetSectionId: null,
	targetCellKey: null,
};

/** Whether a viewport point is inside an element's box. */
function pointerInside(node: HTMLElement, clientX: number, clientY: number) {
	const rect = node.getBoundingClientRect();
	return (
		clientX >= rect.left &&
		clientX <= rect.right &&
		clientY >= rect.top &&
		clientY <= rect.bottom
	);
}

/**
 * Where a section tile would land if it were released here. The order is the
 * one the wall reads: the extract bar, a tile of the same section (a reorder),
 * another section (a move), then the empty page around the grid (an extract).
 */
function hitTestCellDrop(
	clientX: number,
	clientY: number,
	payload: CellDragPayload,
): CellDropTarget {
	// A shortcut only exists inside its room: it can be reordered, never taken
	// out of the section and never handed to another one.
	const isShortcut = payload.spec?.kind === "shortcut";
	if (!isShortcut) {
		for (const node of document.querySelectorAll<HTMLElement>(
			"[data-extract-drop-zone]",
		)) {
			if (pointerInside(node, clientX, clientY)) {
				return { mode: "extract", targetSectionId: null, targetCellKey: null };
			}
		}
	}
	for (const node of document.querySelectorAll<HTMLElement>(
		"[data-section-cell-key]",
	)) {
		const sectionId = node.dataset.sectionCellSection;
		const cellKey = node.dataset.sectionCellKey;
		if (!sectionId || !cellKey) continue;
		if (sectionId !== payload.sectionId || cellKey === payload.cellKey)
			continue;
		if (pointerInside(node, clientX, clientY)) {
			return {
				mode: "reorder",
				targetSectionId: sectionId,
				targetCellKey: cellKey,
			};
		}
	}
	if (isShortcut) return NO_CELL_DROP;
	const sections = [
		...document.querySelectorAll<HTMLElement>("[data-section-id]"),
	];
	for (const node of sections) {
		const sectionId = node.dataset.sectionId;
		if (!sectionId || sectionId === payload.sectionId) continue;
		if (pointerInside(node, clientX, clientY)) {
			return {
				mode: "move-section",
				targetSectionId: sectionId,
				targetCellKey: null,
			};
		}
	}
	// Released back inside its own section margin: a no-op, not an extract.
	const own = sections.find(
		(node) => node.dataset.sectionId === payload.sectionId,
	);
	if (own && pointerInside(own, clientX, clientY)) return NO_CELL_DROP;
	return { mode: "extract", targetSectionId: null, targetCellKey: null };
}

/** The grid cell a viewport point is over, when it is over the grid itself. */
function gridPositionForPointer(
	clientX: number,
	clientY: number,
	root: HTMLElement | null,
	cols: number,
	metrics: { rowHeight: number; margin: [number, number] },
): { x: number; y: number } | undefined {
	const grid = root?.querySelector<HTMLElement>(".react-grid-layout");
	if (!grid) return undefined;
	const rect = grid.getBoundingClientRect();
	if (!(rect.width > 0)) return undefined;
	const withinX = clientX - rect.left;
	const withinY = clientY - rect.top;
	if (withinX < 0 || withinY < 0 || withinX > rect.width) return undefined;
	const [, marginY] = metrics.margin;
	const row = Math.floor(withinY / (metrics.rowHeight + marginY));
	// The canonical layout is the 8-column one, so the column is read as a
	// fraction of the grid: a drop keeps its relative place at any breakpoint.
	const col = Math.floor((withinX / rect.width) * cols);
	return {
		x: Math.min(Math.max(col, 0), Math.max(0, cols - 1)),
		y: Math.max(0, row),
	};
}

/** How many cells a section draws: beyond four, the room sheet shows them. */
function sectionCellCount(section: CardConfig): number {
	return section.cellSpecs
		? Object.keys(section.cellSpecs).length
		: (section.entityIds?.length ?? 0);
}

/** The one toast both the drag and the picker speak. */
function sectionMoveMessage(
	source: Pick<CardConfig, "title" | "entityId">,
	targetId: string,
	next: DashboardState,
): string {
	const target = next.cards.find((card) => card.id === targetId);
	const title = target?.title || target?.entityId || "";
	const suffix =
		target && sectionCellCount(target) > 4
			? " (visible dans la fiche pièce)"
			: "";
	return `"${source.title || source.entityId}" intégré dans "${title}"${suffix}`;
}

const resolveTriggerDomain = (
	entityId: string,
): "script" | "scene" | "button" | "automation" => {
	const domain = entityId.split(".")[0];
	if (
		domain === "script" ||
		domain === "scene" ||
		domain === "button" ||
		domain === "automation"
	) {
		return domain;
	}
	return "script";
};

const sameStringList = (a?: string[], b?: string[]) => {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	return a.every((val, idx) => val === b[idx]);
};

interface GridCardMemoProps {
	config: CardConfig;
	defaultWeatherEntityId?: string;
	/** Stable `useCallback` opener for the section editor. */
	onEditSection?: (cardId: string) => void;
}

/**
 * `config` is rebuilt on every dashboard render, so the comparator looks at the
 * fields a card actually draws: a size, subtitle or room-wiring change has to
 * repaint it, and nothing else may.
 */
export const sameGridCardProps = (
	prev: GridCardMemoProps,
	next: GridCardMemoProps,
) =>
	prev.config.id === next.config.id &&
	prev.config.type === next.config.type &&
	prev.config.entityId === next.config.entityId &&
	prev.config.title === next.config.title &&
	prev.config.subtitle === next.config.subtitle &&
	prev.config.statusEntityId === next.config.statusEntityId &&
	prev.config.targetEntityId === next.config.targetEntityId &&
	prev.config.showTitle === next.config.showTitle &&
	prev.config.showSubtitle === next.config.showSubtitle &&
	prev.config.showStatus === next.config.showStatus &&
	prev.config.size === next.config.size &&
	prev.config.roomKey === next.config.roomKey &&
	prev.config.cellSpecs === next.config.cellSpecs &&
	prev.defaultWeatherEntityId === next.defaultWeatherEntityId &&
	prev.onEditSection === next.onEditSection &&
	sameStringList(prev.config.entityIds, next.config.entityIds) &&
	sameStringList(prev.config.relatedEntityIds, next.config.relatedEntityIds);

export const MemoizedGridCard = memo(function MemoizedGridCard({
	config,
	defaultWeatherEntityId,
	onEditSection,
}: {
	config: CardConfig;
	defaultWeatherEntityId?: string;
	onEditSection?: (cardId: string) => void;
}) {
	const commonClasses = "w-full h-full";
	// The comparator only accepts a stable `onEditSection`: binding the card id
	// here keeps every render from handing the card a fresh closure.
	const openSectionEditor = useCallback(
		() => onEditSection?.(config.id),
		[onEditSection, config.id],
	);
	const multiIds = (
		config.entityIds?.length
			? config.entityIds
			: config.entityId
				? [config.entityId]
				: []
	) as EntityName[];

	const standalone = specForStandaloneCard(
		config.type,
		config.entityId,
		config.relatedEntityIds,
	);

	const renderCard = () => {
		switch (config.type) {
			case "light":
				return (
					<AuroraLightCard
						entityId={config.entityId as EntityName}
						groupEntityIds={config.relatedEntityIds as EntityName[] | undefined}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "switch":
				return (
					<AuroraSwitchCard
						entityId={config.entityId as EntityName}
						className={commonClasses}
					/>
				);
			case "button":
				return (
					<AuroraButtonCard
						entityId={config.entityId as EntityName}
						title={config.title}
						className={commonClasses}
					/>
				);
			case "climate":
				return (
					<AuroraClimateCard
						entityId={config.entityId as EntityName}
						className={commonClasses}
					/>
				);
			case "fan":
				return (
					<AuroraFanCard
						entityId={config.entityId as EntityName}
						className={commonClasses}
					/>
				);
			case "cover":
				return (
					<AuroraCoverCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "sensor":
				return (
					<AuroraSensorCard
						entityId={config.entityId as EntityName}
						className={commonClasses}
					/>
				);
			case "binary_sensor":
				return (
					<AuroraBinarySensorCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "gauge":
				return (
					<AuroraGaugeCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "number":
				return (
					<AuroraNumberCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "select":
				return (
					<AuroraSelectCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "lock":
				return (
					<AuroraLockCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "media_player":
				return (
					<AuroraMediaPlayerCard
						entityId={config.entityId as EntityName}
						className={commonClasses}
					/>
				);
			case "scene":
				return (
					<AuroraSceneCard
						entityId={config.entityId as EntityName}
						className={commonClasses}
					/>
				);
			case "timer":
				return (
					<AuroraTimerCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "trigger":
				return (
					<AuroraTriggerCard
						domain={resolveTriggerDomain(config.entityId)}
						target={config.entityId}
						title={config.title}
						className={commonClasses}
					/>
				);
			case "picture":
				return (
					<AuroraPictureCard
						entityId={config.entityId as EntityName}
						title={config.title}
						className={commonClasses}
					/>
				);
			case "time":
				return (
					<AuroraTimeCard
						entityId={
							config.entityId && config.entityId !== "time"
								? (config.entityId as EntityName)
								: undefined
						}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "weather": {
				const resolvedWeatherId =
					config.entityId && config.entityId !== "weather"
						? config.entityId
						: defaultWeatherEntityId;
				if (!resolvedWeatherId) {
					return (
						<div className="w-full h-full rounded-[24px] bg-zinc-900/90 border border-white/10 p-4 flex items-center justify-center text-xs text-zinc-400">
							No weather entity configured
						</div>
					);
				}
				return (
					<AuroraWeatherCard
						entityId={resolvedWeatherId as EntityName}
						className={commonClasses}
					/>
				);
			}
			case "camera":
				return (
					<AuroraCameraCard
						entityId={config.entityId as EntityName}
						relatedEntityIds={
							config.relatedEntityIds as EntityName[] | undefined
						}
						className={commonClasses}
					/>
				);
			case "calendar":
				return (
					<AuroraCalendarCard
						entity={
							config.entityId ? (config.entityId as EntityName) : undefined
						}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "alarm":
				return (
					<AuroraAlarmCard
						entityId={config.entityId as EntityName}
						relatedEntityIds={
							config.relatedEntityIds as EntityName[] | undefined
						}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "vacuum":
				return (
					<AuroraVacuumCard
						entityId={config.entityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "garbage_collection":
				return (
					<AuroraGarbageCollectionCard
						entity={
							config.entityId ? (config.entityId as EntityName) : undefined
						}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "entities":
				return (
					<AuroraEntitiesCard
						entityIds={multiIds}
						title={config.title}
						className={commonClasses}
					/>
				);
			case "actions":
				return (
					<AuroraActionBarCard
						title={config.title}
						entityIds={multiIds}
						className={commonClasses}
					/>
				);
			case "status_list":
				return (
					<AuroraStatusListCard
						title={config.title}
						entityIds={multiIds}
						className={commonClasses}
					/>
				);
			case "area":
				return (
					<AuroraAreaCard
						title={config.title || "Room"}
						subtitle={config.subtitle}
						statusEntityId={config.statusEntityId}
						targetEntityId={config.targetEntityId}
						showTitle={config.showTitle}
						showSubtitle={config.showSubtitle}
						showStatus={config.showStatus}
						onEditSection={onEditSection ? openSectionEditor : undefined}
						entityIds={multiIds}
						relatedEntityIds={config.relatedEntityIds}
						roomKey={roomKeyForCard(config)}
						cellSpecs={config.cellSpecs}
						sectionId={config.id}
						className={commonClasses}
					/>
				);
			case "family":
				return (
					<AuroraFamilyCard
						people={multiIds}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "water_heater":
				return (
					<AuroraWaterHeaterCard
						entityId={config.entityId as EntityName}
						temperatureSensorId={standalone?.temperatureSensorId as EntityName}
						chargingBinaryId={standalone?.chargingBinaryId as EntityName}
						targetNumberId={standalone?.targetNumberId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "ev_charger":
				return (
					<AuroraEvChargerCard
						entityId={config.entityId as EntityName}
						powerEntityId={standalone?.powerEntityId as EntityName}
						statusEntityId={standalone?.statusEntityId as EntityName}
						toggleEntityId={standalone?.toggleEntityId as EntityName}
						currentLimitEntityId={
							standalone?.currentLimitEntityId as EntityName
						}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "fridge":
				return (
					<AuroraFridgeCard
						entityId={config.entityId as EntityName}
						doorEntityId={standalone?.doorEntityId as EntityName}
						ecoSwitchEntityId={standalone?.ecoSwitchEntityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "nest_hub":
				return (
					<AuroraNestHubCard
						entityId={config.entityId as EntityName}
						mediaPlayerEntityId={standalone?.mediaPlayerEntityId as EntityName}
						timersEntityId={standalone?.timersEntityId as EntityName}
						alarmsEntityId={standalone?.alarmsEntityId as EntityName}
						alarmVolumeEntityId={standalone?.alarmVolumeEntityId as EntityName}
						dndSwitchEntityId={standalone?.dndSwitchEntityId as EntityName}
						rebootButtonEntityId={
							standalone?.rebootButtonEntityId as EntityName
						}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "person":
				return (
					<AuroraPersonCard
						entityId={config.entityId as EntityName}
						lastChangedEntityId={standalone?.lastChangedEntityId as EntityName}
						trackerEntityId={standalone?.trackerEntityId as EntityName}
						titleOverride={config.title}
						className={commonClasses}
					/>
				);
			case "car":
				return (
					<AuroraCarCard
						entityId={config.entityId as EntityName}
						relatedEntityIds={
							config.relatedEntityIds as EntityName[] | undefined
						}
						carName={config.title}
						className={commonClasses}
					/>
				);
			default:
				return null;
		}
	};

	const content = renderCard();
	if (!content) return null;

	return (
		<AuroraErrorBoundary label={config.title || config.type}>
			{content}
		</AuroraErrorBoundary>
	);
}, sameGridCardProps);

const rooms = [
	{ id: "Home", icon: Home, label: "Home" },
	{ id: "Living Room", icon: Sofa, label: "Living Room" },
	{ id: "Kitchen", icon: Utensils, label: "Kitchen" },
	{ id: "Bedroom", icon: BedDouble, label: "Bedroom" },
	{ id: "Office", icon: Briefcase, label: "Office" },
	{ id: "Energy", icon: Zap, label: "Energy" },
	{ id: "Car", icon: CarFront, label: "My Car" },
];

export function Dashboard() {
	const user = useUser();
	const [activeRoom, setActiveRoom] = useState("Home");
	const [isEditMode, setIsEditMode] = useState(false);
	const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
	const [view, setView] = useState<"dashboard" | "car" | "energy">("dashboard");
	const [weatherDialogOpen, setWeatherDialogOpen] = useState(false);
	// Drag state lives in state for the paint and in refs for the gesture:
	// `onDragStop` must read the section under the pointer synchronously.
	const [draggingStandaloneId, setDraggingStandaloneId] = useState<
		string | null
	>(null);
	const [dropTargetSectionId, setDropTargetSectionId] = useState<string | null>(
		null,
	);
	const [movingCardId, setMovingCardId] = useState<string | null>(null);
	const draggingStandaloneRef = useRef<string | null>(null);
	const dropTargetSectionRef = useRef<string | null>(null);
	const weatherEntities = useEntitiesByDomain("weather");
	const primaryWeatherEntityId = weatherEntities[0]?.entityId;

	const { width, containerRef } = useContainerWidth();

	// --- CARD STATE MANAGEMENT ---
	// A kiosk with no saved layout gets the 4×2 wall of room cards built from
	// what Home Assistant actually exposes, or the domain-based dashboard when
	// no entity name carries a room.
	const [dashboard, setDashboard] = useState<DashboardState>(() =>
		loadDashboard(
			localStorage,
			buildFirstRunDashboard(useStore.getState().entities ?? {}),
		),
	);
	const [layoutMode, setLayoutMode] = useState<LayoutMode>(() =>
		loadLayoutMode(localStorage),
	);
	const cardsConfig = dashboard.cards;
	const layout = dashboard.layout;
	const vehicleCard = cardsConfig.find((c) => c.type === "car");

	// The gesture handlers commit against the dashboard they can see, without
	// rebuilding the section context on every unrelated edit.
	const dashboardRef = useRef(dashboard);
	dashboardRef.current = dashboard;
	// A press on a section tile lives in refs until it becomes a real drag: the
	// wall must not repaint for the pixels a press travels.
	const [cellDrag, setCellDrag] = useState<CellDragPayload | null>(null);
	const [cellDropTarget, setCellDropTarget] = useState<CellDropTarget | null>(
		null,
	);
	const [editingCell, setEditingCell] = useState<CellDragPayload | null>(null);
	const cellDragRef = useRef<CellDragSession | null>(null);
	const cellDragListenersRef = useRef<(() => void) | null>(null);
	const ghostRef = useRef<HTMLDivElement | null>(null);
	const detachCellDragListeners = useCallback(() => {
		cellDragListenersRef.current?.();
		cellDragListenersRef.current = null;
	}, []);

	// Stable identity: `MemoizedGridCard` compares it, so an inline closure
	// would repaint every section on every dashboard render.
	const handleOpenSectionEditor = useCallback(
		(cardId: string) => setEditingSectionId(cardId),
		[],
	);
	const editingSection = useMemo(
		() => cardsConfig.find((card) => card.id === editingSectionId) ?? null,
		[cardsConfig, editingSectionId],
	);
	const areaSections = useMemo(
		() => cardsConfig.filter((card) => card.type === "area"),
		[cardsConfig],
	);
	const movingCard = useMemo(
		() => cardsConfig.find((card) => card.id === movingCardId) ?? null,
		[cardsConfig, movingCardId],
	);

	const visibleCardsConfig = useMemo(() => {
		if (activeRoom === "Home") return cardsConfig;
		return cardsConfig.filter((card) => {
			const candidateText = [
				card.title,
				card.entityId,
				...(card.entityIds ?? []),
				...(card.relatedEntityIds ?? []),
			]
				.filter(Boolean)
				.join(" ");
			return matchesSidebarRoom(activeRoom, candidateText);
		});
	}, [activeRoom, cardsConfig]);

	const visibleLayout = useMemo(() => {
		if (activeRoom === "Home") return layout;
		const visibleIds = new Set(visibleCardsConfig.map((c) => c.id));
		return layout.filter((item) => visibleIds.has(item.i));
	}, [activeRoom, layout, visibleCardsConfig]);

	const handleLayoutModeChange = (mode: LayoutMode) => {
		setLayoutMode(mode);
		saveLayoutMode(localStorage, mode);
	};

	const zoneBreakpoint = breakpointForWidth(width);
	const zoneCols =
		zoneBreakpoint === "wide" ? 8 : zoneBreakpoint === "medium" ? 6 : 2;

	// Same rule the grid applies internally, so the row height and the
	// persisted layout can never disagree with the columns being rendered.
	const currentBreakpoint = getBreakpointFromWidth(
		DASHBOARD_BREAKPOINTS,
		width,
	);
	const gridMetrics = DASHBOARD_GRID_METRICS[currentBreakpoint];

	const responsiveLayouts = useMemo(
		() =>
			buildResponsiveLayouts(
				visibleCardsConfig,
				visibleLayout,
				activeRoom === "Home" ? dashboard.layouts : undefined,
			),
		[visibleCardsConfig, visibleLayout, activeRoom, dashboard.layouts],
	);
	const canEditGrid = isEditMode && activeRoom === "Home";
	const zoneLayout = useMemo(() => {
		if (layoutMode !== "zones") return [];
		return planZones(
			visibleCardsConfig.map((c) => ({
				id: c.id,
				zone: classifyCardZone(c),
				size: c.size,
			})),
			zoneBreakpoint,
		);
	}, [layoutMode, visibleCardsConfig, zoneBreakpoint]);

	const persist = useCallback((next: DashboardState) => {
		setDashboard(next);
		if (!saveDashboard(localStorage, next)) {
			toast.warning("Unable to save dashboard layout");
		}
	}, []);

	/**
	 * Commit the drop a pointer just made. The drop target is hit-tested again
	 * at the release point, so a gesture that ends between two paints still
	 * lands where the finger was.
	 */
	const applyCellDrop = useCallback(
		(
			payload: CellDragPayload,
			drop: CellDropTarget,
			point: { x: number; y: number },
		) => {
			const state = dashboardRef.current;
			const entities = useStore.getState().entities ?? {};
			if (
				drop.mode === "reorder" &&
				drop.targetSectionId &&
				drop.targetCellKey
			) {
				const next = reorderSectionCells(
					state,
					payload.sectionId,
					payload.cellKey,
					drop.targetCellKey,
					entities,
				);
				if (next !== state) {
					persist(next);
					toast.success("Position mise à jour");
				}
				return;
			}
			if (drop.mode === "move-section" && drop.targetSectionId) {
				const targetSectionId = drop.targetSectionId;
				const next = moveSectionCellToSection(
					state,
					payload.sectionId,
					payload.cellKey,
					targetSectionId,
					entities,
				);
				if (next !== state) {
					persist(next);
					const target = state.cards.find(
						(card) => card.id === targetSectionId,
					);
					toast.success(
						`${payload.label} déplacée dans ${target?.title || target?.entityId || "la section"}`,
					);
				}
				return;
			}
			if (drop.mode !== "extract") return;
			const dropPosition =
				layoutMode === "grid"
					? gridPositionForPointer(
							point.x,
							point.y,
							containerRef.current,
							DASHBOARD_COLS.lg,
							gridMetrics,
						)
					: undefined;
			const next = extractCardFromSection(
				state,
				payload.sectionId,
				payload.cellKey,
				entities,
				dropPosition,
			);
			if (next !== state) {
				persist(next);
				toast.success(`${payload.label} sortie sur le tableau de bord`);
			}
		},
		[containerRef, gridMetrics, layoutMode, persist],
	);

	/**
	 * Pressing a section tile. Below the threshold the press is a tap and opens
	 * the tile menu; past it the wall gets a ghost that only ever moves through
	 * `style.transform`, and React is told about the hover target alone.
	 */
	const handleCellPointerDown = useCallback(
		(payload: CellDragPayload, event: React.PointerEvent<HTMLElement>) => {
			if (!canEditGrid) return;
			// Only the primary button drags: a right click must fall through.
			if (event.pointerType === "mouse" && event.button !== 0) return;
			event.stopPropagation();
			detachCellDragListeners();

			const rect = event.currentTarget.getBoundingClientRect();
			const session: CellDragSession = {
				payload,
				startX: event.clientX,
				startY: event.clientY,
				lastX: event.clientX,
				lastY: event.clientY,
				grabOffsetX: event.clientX - rect.left,
				grabOffsetY: event.clientY - rect.top,
				active: false,
				drop: NO_CELL_DROP,
			};
			cellDragRef.current = session;

			const moveGhost = () => {
				const ghost = ghostRef.current;
				if (!ghost) return;
				ghost.style.transform = `translate3d(${session.lastX - session.grabOffsetX}px, ${session.lastY - session.grabOffsetY}px, 0)`;
			};
			const reset = () => {
				cellDragRef.current = null;
				setCellDrag(null);
				setCellDropTarget(null);
				detachCellDragListeners();
			};

			const handleMove = (moveEvent: PointerEvent) => {
				session.lastX = moveEvent.clientX;
				session.lastY = moveEvent.clientY;
				if (!session.active) {
					const distance = Math.hypot(
						session.lastX - session.startX,
						session.lastY - session.startY,
					);
					if (distance <= CELL_DRAG_THRESHOLD) return;
					session.active = true;
					setCellDrag(payload);
				}
				moveGhost();
				const next = hitTestCellDrop(session.lastX, session.lastY, payload);
				const previous = session.drop;
				if (
					next.mode === previous.mode &&
					next.targetSectionId === previous.targetSectionId &&
					next.targetCellKey === previous.targetCellKey
				) {
					return;
				}
				session.drop = next;
				setCellDropTarget(next);
			};

			const handleUp = (upEvent: PointerEvent) => {
				const wasActive = session.active;
				const point = { x: upEvent.clientX, y: upEvent.clientY };
				reset();
				if (!wasActive) {
					// A tap opens the tile menu, never the card's own action.
					setEditingCell(payload);
					return;
				}
				applyCellDrop(
					payload,
					hitTestCellDrop(point.x, point.y, payload),
					point,
				);
			};

			const handleCancel = () => reset();

			window.addEventListener("pointermove", handleMove);
			window.addEventListener("pointerup", handleUp);
			window.addEventListener("pointercancel", handleCancel);
			cellDragListenersRef.current = () => {
				window.removeEventListener("pointermove", handleMove);
				window.removeEventListener("pointerup", handleUp);
				window.removeEventListener("pointercancel", handleCancel);
			};
		},
		[applyCellDrop, canEditGrid, detachCellDragListeners],
	);

	/** The ghost is placed as it mounts: a first frame at 0,0 would flash. */
	const attachGhost = useCallback((node: HTMLDivElement | null) => {
		ghostRef.current = node;
		const session = cellDragRef.current;
		if (!node || !session?.active) return;
		node.style.transform = `translate3d(${session.lastX - session.grabOffsetX}px, ${session.lastY - session.grabOffsetY}px, 0)`;
	}, []);

	useEffect(() => detachCellDragListeners, [detachCellDragListeners]);

	const sectionEditValue = useMemo<SectionEditContextValue>(
		() => ({
			isEditMode: canEditGrid,
			activeSectionId: cellDrag?.sectionId ?? null,
			activeCellKey: cellDrag?.cellKey ?? null,
			hoverTargetSectionId: cellDropTarget?.targetSectionId ?? null,
			hoverTargetCellKey: cellDropTarget?.targetCellKey ?? null,
			onCellPointerDown: handleCellPointerDown,
			onCellActivate: setEditingCell,
		}),
		[canEditGrid, cellDrag, cellDropTarget, handleCellPointerDown],
	);

	// Add Card Dialog State
	const [isAddCardOpen, setIsAddCardOpen] = useState(false);

	const handleAddCard = (config: CardConfig) => {
		persist(addCardToDashboard(dashboard, config));
		toast.success(`Added ${config.title || config.entityId}`);
	};

	const handleSaveSection = (cardId: string, patch: SectionCardPatch) => {
		persist(updateCardInDashboard(dashboard, cardId, patch));
		toast.success("Section mise à jour");
	};

	const handleApplySectionVisibilityToAll = (
		visibility: Pick<CardConfig, "showTitle" | "showSubtitle" | "showStatus">,
	) => {
		persist(applySectionVisibilityToAll(dashboard, visibility));
		toast.success("Visibilité appliquée à toutes les sections");
	};

	/** The section the tile menu is open on, with its tiles in render order. */
	const editingCellKeys = useMemo(() => {
		if (!editingCell) return [];
		const section = cardsConfig.find(
			(card) => card.id === editingCell.sectionId,
		);
		if (!section) return [];
		const entityIds = section.entityIds?.length
			? section.entityIds
			: section.entityId
				? [section.entityId]
				: [];
		const specs =
			section.cellSpecs && Object.keys(section.cellSpecs).length > 0
				? section.cellSpecs
				: undefined;
		return resolveRoomCells(roomKeyForCard(section), entityIds, {}, specs).map(
			(spec) => spec.cellId ?? spec.entityId,
		);
	}, [cardsConfig, editingCell]);

	const handleCellMenuExtract = () => {
		if (!editingCell) return;
		const next = extractCardFromSection(
			dashboard,
			editingCell.sectionId,
			editingCell.cellKey,
			useStore.getState().entities ?? {},
		);
		setEditingCell(null);
		if (next === dashboard) return;
		persist(next);
		toast.success(`${editingCell.label} sortie sur le tableau de bord`);
	};

	const handleCellMenuMove = (targetSectionId: string) => {
		if (!editingCell) return;
		const next = moveSectionCellToSection(
			dashboard,
			editingCell.sectionId,
			editingCell.cellKey,
			targetSectionId,
			useStore.getState().entities ?? {},
		);
		setEditingCell(null);
		if (next === dashboard) return;
		persist(next);
		const target = cardsConfig.find((card) => card.id === targetSectionId);
		toast.success(
			`${editingCell.label} déplacée dans ${target?.title || target?.entityId || "la section"}`,
		);
	};

	const handleCellMenuReorder = (direction: -1 | 1) => {
		if (!editingCell) return;
		const index = editingCellKeys.indexOf(editingCell.cellKey);
		const targetCellKey = editingCellKeys[index + direction];
		if (!targetCellKey) return;
		const next = reorderSectionCells(
			dashboard,
			editingCell.sectionId,
			editingCell.cellKey,
			targetCellKey,
			useStore.getState().entities ?? {},
		);
		if (next === dashboard) return;
		persist(next);
		toast.success("Position mise à jour");
	};

	// --- 2. Map config to Components ---
	const initialCards = useMemo(() => {
		return visibleCardsConfig.map((c) => ({
			id: c.id,
			type: c.type,
			entityId: c.entityId,
			title: c.title,
			component: (
				<MemoizedGridCard
					config={c}
					defaultWeatherEntityId={primaryWeatherEntityId}
					onEditSection={handleOpenSectionEditor}
				/>
			),
		}));
	}, [visibleCardsConfig, primaryWeatherEntityId, handleOpenSectionEditor]);

	const handleMoveCardToSection = (cardId: string, sectionId: string) => {
		const source = dashboard.cards.find((card) => card.id === cardId);
		const next = moveCardIntoSection(
			dashboard,
			cardId,
			sectionId,
			useStore.getState().entities ?? {},
		);
		if (source && next !== dashboard) {
			persist(next);
			toast.success(sectionMoveMessage(source, sectionId, next));
		}
		setMovingCardId(null);
	};

	const handleDragStart: EventCallback = (_layout, oldItem) => {
		const cardId = oldItem?.i;
		if (!cardId) return;
		const card = cardsConfig.find((entry) => entry.id === cardId);
		if (!card || !canDropCardIntoSection(card)) return;
		draggingStandaloneRef.current = cardId;
		setDraggingStandaloneId(cardId);
	};

	const handleDrag: EventCallback = (
		_layout,
		_oldItem,
		_newItem,
		_placeholder,
		event,
		element,
	) => {
		const sourceId = draggingStandaloneRef.current;
		if (!sourceId) return;
		const point = extractPointerPoint(event, element);
		const next = findDropTargetSection(
			point.x,
			point.y,
			sourceId,
			containerRef.current,
		);
		// Only a changed target repaints the wall.
		if (next === dropTargetSectionRef.current) return;
		dropTargetSectionRef.current = next;
		setDropTargetSectionId(next);
	};

	const handleDragStop: EventCallback = (
		newLayout,
		oldItem,
		_newItem,
		_placeholder,
		event,
		element,
	) => {
		if (!canEditGrid) return;
		const draggingId = draggingStandaloneRef.current;
		const sourceId = draggingId ?? oldItem?.i ?? null;
		const point = extractPointerPoint(event, element);
		const targetId =
			findDropTargetSection(point.x, point.y, sourceId, containerRef.current) ??
			dropTargetSectionRef.current;

		// Reset before any state lands, so the next gesture starts clean.
		draggingStandaloneRef.current = null;
		dropTargetSectionRef.current = null;
		setDraggingStandaloneId(null);
		setDropTargetSectionId(null);

		if (sourceId && targetId) {
			const source = dashboard.cards.find((card) => card.id === sourceId);
			const next = moveCardIntoSection(
				dashboard,
				sourceId,
				targetId,
				useStore.getState().entities ?? {},
			);
			if (next !== dashboard) {
				persist(next);
				if (source) {
					toast.success(sectionMoveMessage(source, targetId, next));
				}
				// The cancelled drag position is not the layout to keep.
				return;
			}
		}

		// `allowOverlap` was on: compact what the drag left behind.
		const layoutToSave = draggingId
			? verticalCompactor.compact(newLayout, DASHBOARD_COLS[currentBreakpoint])
			: newLayout;
		persist(updateDashboardLayout(dashboard, currentBreakpoint, layoutToSave));
	};

	const handleResetLayout = () => {
		persist(resetDashboardLayout(dashboard));
		toast.success("Layout reset!");
	};

	const handleSaveLayout = () => {
		toast.success("Layout saved!");
		setIsEditMode(false);
	};

	const toggleEditMode = () => {
		if (isEditMode) {
			handleSaveLayout();
		} else {
			setIsEditMode(true);
			toast.info("Edit mode enabled - Drag cards");
		}
	};

	const removeCard = (cardId: string) => {
		persist(removeCardFromDashboard(dashboard, cardId));
		toast.success("Card removed");
	};

	const vibrate = (pattern: number) => {
		if (typeof navigator !== "undefined" && navigator.vibrate)
			navigator.vibrate(pattern);
	};

	return (
		<div className="min-h-screen bg-zinc-950 relative overflow-hidden selection:bg-pink-500/30">
			<div className="fixed inset-0 bg-gradient-to-br from-stone-950 via-amber-950/20 to-stone-900 -z-10 pointer-events-none" />

			{/* Navigation: bottom dock below md, adaptive left rail above */}
			<motion.div
				initial={{ opacity: 0, x: -20 }}
				animate={{ opacity: 1, x: 0 }}
				transition={{ duration: 0.5 }}
				className="fixed inset-x-3 bottom-3 z-50 mx-auto flex h-16 max-w-[540px] flex-row items-center justify-around gap-1 rounded-full border border-white/10 px-2 md:inset-x-auto md:bottom-auto md:left-4 md:top-1/2 md:mx-0 md:h-auto md:max-h-[calc(100vh-2rem)] md:w-[68px] md:-translate-y-1/2 md:flex-col md:items-center md:justify-start md:gap-4 md:overflow-y-auto md:rounded-[40px] md:px-0 md:py-5 lg:left-6 lg:w-[80px] lg:gap-7 lg:py-8"
				style={{
					backgroundColor: "rgba(24, 24, 27, 0.86)",
					boxShadow: "0 10px 20px rgba(0,0,0,0.3)",
				}}
			>
				{rooms.map((room) => {
					const isActive =
						room.id === "Car"
							? view === "car"
							: room.id === "Energy"
								? view === "energy"
								: view === "dashboard" && activeRoom === room.id;

					return (
						<button
							key={room.id}
							aria-label={room.label}
							onClick={() => {
								vibrate(10);
								if (room.id === "Car") {
									setView("car");
								} else if (room.id === "Energy") {
									setView("energy");
								} else {
									setActiveRoom(room.id);
									setView("dashboard");
								}
							}}
							className={cn(
								"w-11 h-11 md:w-[56px] md:h-[56px] rounded-full flex items-center justify-center transition-all duration-300 relative group",
								isActive ? "text-white" : "text-white/40 hover:text-white/60",
							)}
						>
							{isActive && (
								<motion.div
									layoutId="activeRail"
									className="absolute inset-0 bg-white/10 rounded-full"
									transition={{
										type: "spring",
										stiffness: 300,
										damping: 30,
									}}
								/>
							)}
							<room.icon
								className="w-6 h-6 md:w-7 md:h-7 relative z-10"
								strokeWidth={1.5}
							/>
							<div className="hidden md:block absolute left-full ml-4 px-3 py-1.5 bg-zinc-900/95 text-white text-xs font-medium rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap border border-white/15">
								{room.label}
							</div>
						</button>
					);
				})}

				<div className="hidden md:block w-8 h-[1px] bg-white/10" />

				<button
					type="button"
					aria-label="Edit Layout"
					onClick={() => {
						toggleEditMode();
						vibrate(10);
					}}
					className={cn(
						"w-11 h-11 md:w-[56px] md:h-[56px] rounded-full flex items-center justify-center transition-all duration-300",
						isEditMode
							? "text-white bg-blue-500/20 ring-1 ring-blue-500/50"
							: "text-white/30 hover:text-white/50",
					)}
				>
					<Settings className="w-6 h-6" />
				</button>
			</motion.div>

			{/* Status Header: flows above the greeting on phones, pinned from md */}
			<div className="px-4 pt-4 sm:px-6 md:contents">
				<DashboardHeaderStatus
					weatherDialogOpen={weatherDialogOpen}
					onWeatherDialogOpenChange={setWeatherDialogOpen}
					isEditMode={isEditMode}
					onResetLayout={handleResetLayout}
					onSaveLayout={handleSaveLayout}
					onVibrate={() => vibrate(10)}
				/>
			</div>

			<Suspense fallback={null}>
				<AnimatePresence>
					{view === "car" && (
						<AuroraCarView
							onClose={() => setView("dashboard")}
							vehicleEntityId={vehicleCard?.entityId as EntityName | undefined}
							relatedEntityIds={
								vehicleCard?.relatedEntityIds as EntityName[] | undefined
							}
						/>
					)}
					{view === "energy" && (
						<AuroraEnergyView onClose={() => setView("dashboard")} />
					)}
				</AnimatePresence>
			</Suspense>

			<div className="mx-auto max-w-[1800px] pb-28 pl-4 pr-4 pt-4 sm:pl-6 sm:pr-6 md:pb-12 md:pl-[112px] md:pr-6 md:pt-6 lg:pl-[136px] lg:pr-8">
				<div className="mb-4 md:mb-5">
					<h1 className="text-2xl sm:text-3xl md:text-4xl font-light text-white tracking-tight">
						{greetingFor(new Date())},{" "}
						<span className="font-semibold">{user?.name || "Home"}</span>
					</h1>
					<p className="text-white/40 text-base md:text-lg mt-1 font-medium">
						{activeRoom === "Home" ? "Accueil" : activeRoom}
					</p>
				</div>

				{isEditMode && (
					<div className="mb-6 p-4 rounded-2xl bg-zinc-900/90 border border-blue-500/35 flex flex-wrap items-center justify-between gap-3">
						<div className="flex items-center gap-3">
							<div className="w-2 h-2 rounded-full bg-blue-400" />
							<p className="text-white/80 text-sm">
								<strong>Edit Mode Active:</strong>{" "}
								{layoutMode === "zones"
									? "Named zones active (pinned sidebar)"
									: !canEditGrid
										? "Switch to Home to rearrange cards"
										: "Drag cards to rearrange"}
							</p>
						</div>
						<div
							role="group"
							aria-label="Layout mode"
							className="flex items-center rounded-xl bg-black/40 p-1 border border-white/10"
						>
							{(["grid", "zones"] as const).map((mode) => (
								<button
									key={mode}
									type="button"
									onClick={() => handleLayoutModeChange(mode)}
									className={cn(
										"px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors",
										layoutMode === mode
											? "bg-blue-500 text-white"
											: "text-white/60 hover:text-white",
									)}
								>
									{mode}
								</button>
							))}
						</div>
					</div>
				)}

				{/* Extract bar: the one target that means "back on the wall". */}
				{cellDrag && cellDrag.spec?.kind !== "shortcut" && (
					<div
						data-extract-drop-zone="true"
						className={cn(
							"mb-4 flex items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-3 text-xs font-medium transition-colors",
							cellDropTarget?.mode === "extract"
								? "border-blue-400 bg-blue-500/20 text-white"
								: "border-white/15 bg-zinc-900/80 text-white/60",
						)}
					>
						<ArrowUpFromLine className="h-4 w-4" aria-hidden="true" />
						Relâcher ici (ou hors section) pour poser en carte autonome
					</div>
				)}

				<SectionEditProvider value={sectionEditValue}>
					<div
						ref={containerRef}
						className={cn(
							"pb-24 transition-all duration-500 rounded-[2rem]",
							isEditMode && "bg-white/5 ring-1 ring-white/10 p-4",
						)}
						style={{
							backgroundImage: isEditMode
								? "radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)"
								: "none",
							backgroundSize: "24px 24px",
						}}
					>
						{layout.length === 0 && !isEditMode && (
							<div className="h-[400px] flex flex-col items-center justify-center text-zinc-600">
								<LayoutIcon size={48} className="mb-4 opacity-20" />
								<p>Dashboard is empty.</p>
								<button
									onClick={() => toggleEditMode()}
									className="text-blue-500 hover:text-blue-400 mt-2 text-sm"
								>
									Enter Edit Mode
								</button>
							</div>
						)}
						{layout.length > 0 && initialCards.length === 0 && !isEditMode && (
							<div className="h-[320px] flex flex-col items-center justify-center text-zinc-500">
								<LayoutIcon size={40} className="mb-3 opacity-25" />
								<p>No cards matched "{activeRoom}".</p>
								<button
									type="button"
									onClick={() => setActiveRoom("Home")}
									className="text-blue-400 hover:text-blue-300 mt-2 text-sm"
								>
									Show All Cards
								</button>
							</div>
						)}
						{(() => {
							const renderCardShell = (
								card: {
									id: string;
									type: CardConfig["type"];
									entityId: string;
									title?: string;
									component: React.ReactNode;
								},
								showDragHandle: boolean,
							) => (
								<div
									// The drag hit-test reads this attribute off the wall.
									data-section-id={card.type === "area" ? card.id : undefined}
									className="h-full w-full relative overflow-hidden"
								>
									{showDragHandle && (
										<div
											className="drag-handle absolute top-2 left-2 w-8 h-8 bg-zinc-900/90 border border-white/15
                      rounded-lg flex items-center justify-center cursor-grab active:cursor-grabbing z-50 hover:bg-zinc-800/90 transition-colors"
										>
											<svg
												className="w-4 h-4 text-white/60"
												viewBox="0 0 24 24"
												fill="none"
											>
												<circle cx="9" cy="7" r="1.5" fill="currentColor" />
												<circle cx="15" cy="7" r="1.5" fill="currentColor" />
												<circle cx="9" cy="12" r="1.5" fill="currentColor" />
												<circle cx="15" cy="12" r="1.5" fill="currentColor" />
												<circle cx="9" cy="17" r="1.5" fill="currentColor" />
												<circle cx="15" cy="17" r="1.5" fill="currentColor" />
											</svg>
										</div>
									)}

									<div
										className={cn(
											"h-full w-full",
											// A section keeps its tiles grabbable; every other card
											// must not fire its own action while the wall is edited.
											isEditMode &&
												!(card.type === "area" && canEditGrid) &&
												"pointer-events-none",
										)}
										style={{ boxSizing: "border-box" }}
									>
										{card.component}
									</div>

									{isEditMode &&
										card.type === "area" &&
										dropTargetSectionId === card.id && (
											<div className="pointer-events-none absolute inset-0 z-40 rounded-[24px] border-2 border-blue-400 bg-blue-500/15 flex items-start justify-center pt-3">
												<span className="rounded-full bg-blue-500 px-3 py-1 text-xs font-semibold text-white shadow-lg">
													Déposer dans {card.title || "cette section"}
												</span>
											</div>
										)}

									{isEditMode && card.type === "area" && (
										<button
											type="button"
											aria-label="Configurer la section"
											onClick={(e) => {
												e.stopPropagation();
												handleOpenSectionEditor(card.id);
											}}
											className="nodrag absolute -top-2 right-7 w-7 h-7 bg-zinc-800 hover:bg-zinc-700 border border-white/20 rounded-full flex items-center justify-center shadow-lg z-50 transition-all active:scale-90"
										>
											<Pencil className="w-3.5 h-3.5 text-white/80" />
										</button>
									)}

									{isEditMode && (
										<button
											type="button"
											onClick={(e) => {
												e.stopPropagation();
												removeCard(card.id);
											}}
											className="nodrag absolute -top-2 -right-2 w-7 h-7 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center shadow-lg z-50 transition-all active:scale-90"
										>
											<X className="w-4 h-4 text-white" />
										</button>
									)}

									{isEditMode &&
										canDropCardIntoSection(card) &&
										areaSections.length > 0 && (
											<button
												type="button"
												aria-label="Déplacer dans une section"
												onClick={(e) => {
													e.stopPropagation();
													setMovingCardId(card.id);
												}}
												className="nodrag absolute -top-2 right-7 w-7 h-7 bg-zinc-800 hover:bg-zinc-700 border border-white/20 rounded-full flex items-center justify-center shadow-lg z-50 transition-all active:scale-90"
											>
												<FolderInput className="w-3.5 h-3.5 text-white/80" />
											</button>
										)}
								</div>
							);

							if (layoutMode === "zones") {
								return (
									<div
										className="grid"
										style={{
											gridTemplateColumns: `repeat(${zoneCols}, minmax(0, 1fr))`,
											gridAutoRows: `${gridMetrics.rowHeight}px`,
											gap: `${gridMetrics.margin[0]}px`,
										}}
									>
										{initialCards.map((card) => {
											const rect = zoneLayout.find(
												(item) => item.i === card.id,
											);
											if (!rect) return null;
											return (
												<div
													key={card.id}
													className={cn(
														"relative hover:z-[100] z-0",
														isEditMode && "hover:ring-2 hover:ring-blue-400/50",
													)}
													style={{
														gridColumn: `${rect.x + 1} / span ${rect.w}`,
														gridRow: `${rect.y + 1} / span ${rect.h}`,
													}}
												>
													{renderCardShell(card, false)}
												</div>
											);
										})}
									</div>
								);
							}

							return (
								<ResponsiveGridLayout
									className={cn(
										"layout",
										dropTargetSectionId && "aurora-drop-active",
									)}
									width={width}
									breakpoints={DASHBOARD_BREAKPOINTS}
									cols={DASHBOARD_COLS}
									layouts={responsiveLayouts}
									rowHeight={gridMetrics.rowHeight}
									margin={gridMetrics.margin}
									containerPadding={[0, 0]}
									dragConfig={{
										enabled: canEditGrid,
										handle: ".drag-handle",
									}}
									resizeConfig={{
										enabled: false,
									}}
									compactor={
										draggingStandaloneId
											? SECTION_DROP_COMPACTOR
											: verticalCompactor
									}
									onDragStart={handleDragStart}
									onDrag={handleDrag}
									onDragStop={handleDragStop}
								>
									{initialCards.map((card) => (
										<div
											key={card.id}
											className={cn(
												"relative",
												"hover:z-[100] z-0",
												isEditMode && "hover:ring-2 hover:ring-blue-400/50",
											)}
										>
											{renderCardShell(card, canEditGrid)}
										</div>
									))}
								</ResponsiveGridLayout>
							);
						})()}
					</div>
				</SectionEditProvider>
			</div>

			{/* Add Card Button (FAB) */}
			<button
				onClick={() => setIsAddCardOpen(true)}
				className="fixed bottom-24 right-4 md:bottom-6 md:right-6 w-14 h-14 bg-gradient-to-br from-blue-500 to-blue-600 hover:from-blue-400 hover:to-blue-500 rounded-full shadow-xl shadow-blue-500/30 flex items-center justify-center text-white transition-all active:scale-95 z-50"
			>
				<svg
					className="w-6 h-6"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M12 4v16m8-8H4"
					/>
				</svg>
			</button>

			{/* Add Card Dialog */}
			<AuroraErrorBoundary label="Add Card" fallback={null}>
				<AddCardDialog
					open={isAddCardOpen}
					onOpenChange={setIsAddCardOpen}
					onAddCard={handleAddCard}
				/>
			</AuroraErrorBoundary>

			{/* Quick move: pick the section that should absorb this card */}
			<Dialog
				open={movingCard !== null}
				onOpenChange={(next) => {
					if (!next) setMovingCardId(null);
				}}
			>
				<DialogContent
					className="max-w-md"
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
				>
					<DialogHeader>
						<DialogTitle>Déplacer dans une section</DialogTitle>
						<DialogDescription>
							Choisissez la section qui accueillera cette carte.
						</DialogDescription>
					</DialogHeader>
					<div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto [contain:content]">
						{areaSections.map((section) => (
							<button
								key={section.id}
								type="button"
								onClick={() => {
									if (movingCard) {
										handleMoveCardToSection(movingCard.id, section.id);
									}
								}}
								className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-left transition-colors hover:bg-white/10 active:scale-[0.99]"
							>
								<span className="min-w-0">
									<span className="block truncate text-sm font-medium text-white/90">
										{section.title || section.entityId}
									</span>
									<span className="block truncate text-xs font-medium text-zinc-500">
										{`${section.entityIds?.length ?? (section.entityId ? 1 : 0)} entité(s)`}
									</span>
								</span>
								<FolderInput
									className="h-4 w-4 shrink-0 text-white/40"
									aria-hidden="true"
								/>
							</button>
						))}
					</div>
				</DialogContent>
			</Dialog>

			{/* Section header editor */}
			<EditSectionDialog
				open={editingSectionId !== null}
				onOpenChange={(next) => {
					if (!next) setEditingSectionId(null);
				}}
				card={editingSection}
				onSave={handleSaveSection}
				onApplyVisibilityToAll={handleApplySectionVisibilityToAll}
			/>

			{/* Drag ghost: one fixed node, moved only through `translate3d`. */}
			{cellDrag && (
				<div
					ref={attachGhost}
					aria-hidden="true"
					data-cell-drag-ghost="true"
					className="pointer-events-none fixed left-0 top-0 z-[120] rounded-2xl border border-blue-400/60 bg-zinc-900/95 px-3.5 py-2.5 text-sm font-medium text-white shadow-2xl"
				>
					{cellDrag.label}
				</div>
			)}

			{/* What a tap on a section tile offers: leave, move, or reorder. */}
			<Dialog
				open={editingCell !== null}
				onOpenChange={(next) => {
					if (!next) setEditingCell(null);
				}}
			>
				<DialogContent
					className="max-w-sm"
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
				>
					<DialogHeader>
						<DialogTitle>{editingCell?.label}</DialogTitle>
						<DialogDescription>
							Déplacer cette tuile, la sortir sur le tableau de bord ou changer
							sa place dans la section.
						</DialogDescription>
					</DialogHeader>
					{editingCell && (
						<div className="flex flex-col gap-3">
							{editingCell.spec?.kind !== "shortcut" && (
								<button
									type="button"
									onClick={handleCellMenuExtract}
									className="flex items-center justify-between gap-2 rounded-xl border border-blue-400/60 bg-blue-500/20 px-3 py-2.5 text-left text-sm font-medium text-white transition-colors hover:bg-blue-500/30 active:scale-[0.99]"
								>
									Sortir sur le tableau de bord
									<ArrowUpFromLine
										className="h-4 w-4 shrink-0 text-blue-200"
										aria-hidden="true"
									/>
								</button>
							)}

							{editingCell.spec?.kind !== "shortcut" && (
								<div className="flex flex-col gap-1.5">
									<p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
										Déplacer vers une autre section
									</p>
									{areaSections.filter(
										(section) => section.id !== editingCell.sectionId,
									).length === 0 ? (
										<p className="text-xs italic text-white/40">
											Aucune autre section.
										</p>
									) : (
										<div className="flex max-h-[28vh] flex-col gap-1.5 overflow-y-auto [contain:content]">
											{areaSections
												.filter(
													(section) => section.id !== editingCell.sectionId,
												)
												.map((section) => (
													<button
														key={section.id}
														type="button"
														onClick={() => handleCellMenuMove(section.id)}
														className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-sm text-white/90 transition-colors hover:bg-white/10 active:scale-[0.99]"
													>
														<span className="truncate">
															{section.title || section.entityId}
														</span>
														<FolderInput
															className="h-4 w-4 shrink-0 text-white/40"
															aria-hidden="true"
														/>
													</button>
												))}
										</div>
									)}
								</div>
							)}

							<div className="flex flex-col gap-1.5">
								<p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
									Monter / Descendre dans la section
								</p>
								<div className="grid grid-cols-2 gap-1.5">
									<button
										type="button"
										aria-label="Avancer dans la section"
										disabled={editingCellKeys.indexOf(editingCell.cellKey) <= 0}
										onClick={() => handleCellMenuReorder(-1)}
										className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/90 transition-colors hover:bg-white/10 disabled:opacity-40 active:scale-[0.99]"
									>
										<ChevronUp className="h-4 w-4" aria-hidden="true" />
										Avancer
									</button>
									<button
										type="button"
										aria-label="Reculer dans la section"
										disabled={
											editingCellKeys.indexOf(editingCell.cellKey) < 0 ||
											editingCellKeys.indexOf(editingCell.cellKey) >=
												editingCellKeys.length - 1
										}
										onClick={() => handleCellMenuReorder(1)}
										className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/90 transition-colors hover:bg-white/10 disabled:opacity-40 active:scale-[0.99]"
									>
										<ChevronDown className="h-4 w-4" aria-hidden="true" />
										Reculer
									</button>
								</div>
							</div>
						</div>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
