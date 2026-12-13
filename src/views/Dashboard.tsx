import { type EntityName, useStore } from "@hakit/core";
import {
	BedDouble,
	Briefcase,
	CarFront,
	Home,
	LayoutDashboard as LayoutIcon,
	Settings,
	Sofa,
	Utensils,
	X,
	Zap,
} from "lucide-react";
import { lazy, memo, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { AddCardDialog } from "../components/aurora/AddCardDialog";
import { AuroraErrorBoundary } from "../components/aurora/base/AuroraErrorBoundary";
import { DashboardHeaderStatus } from "../components/aurora/DashboardHeaderStatus";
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
	AuroraFamilyCard,
	AuroraFanCard,
	AuroraGarbageCollectionCard,
	AuroraGaugeCard,
	AuroraLightCard,
	AuroraLockCard,
	AuroraMediaPlayerCard,
	AuroraNumberCard,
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
	AuroraWeatherCard,
} from "../components/aurora/registry";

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
import type { Layout } from "react-grid-layout";
import {
	getBreakpointFromWidth,
	ResponsiveGridLayout,
	verticalCompactor,
} from "react-grid-layout";
import { useContainerWidth } from "../hooks/useContainerWidth";
import { useEntitiesByDomain } from "../hooks/useEntitiesByDomain";
import type { CardConfig } from "../lib/cardRegistry";
import { buildFirstRunDashboard } from "../lib/dashboardBuilder";
import {
	addCardToDashboard,
	buildResponsiveLayouts,
	DASHBOARD_BREAKPOINTS,
	DASHBOARD_COLS,
	DASHBOARD_GRID_METRICS,
	type DashboardState,
	type LayoutMode,
	loadDashboard,
	loadLayoutMode,
	removeCardFromDashboard,
	resetDashboardLayout,
	saveDashboard,
	saveLayoutMode,
	updateDashboardLayout,
} from "../lib/dashboardStorage";
import { greetingFor } from "../lib/greeting";
import { matchesSidebarRoom } from "../lib/rooms";
import { cn } from "../lib/utils";
import {
	breakpointForWidth,
	classifyCardZone,
	planZones,
} from "../lib/zoneLayout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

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
	prev.config.size === next.config.size &&
	prev.defaultWeatherEntityId === next.defaultWeatherEntityId &&
	sameStringList(prev.config.entityIds, next.config.entityIds) &&
	sameStringList(prev.config.relatedEntityIds, next.config.relatedEntityIds);

export const MemoizedGridCard = memo(function MemoizedGridCard({
	config,
	defaultWeatherEntityId,
}: {
	config: CardConfig;
	defaultWeatherEntityId?: string;
}) {
	const commonClasses = "w-full h-full";
	const multiIds = (
		config.entityIds?.length
			? config.entityIds
			: config.entityId
				? [config.entityId]
				: []
	) as EntityName[];

	const renderCard = () => {
		switch (config.type) {
			case "light":
				return (
					<AuroraLightCard
						entityId={config.entityId as EntityName}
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
						entityIds={multiIds}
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
	const [view, setView] = useState<"dashboard" | "car" | "energy">("dashboard");
	const [weatherDialogOpen, setWeatherDialogOpen] = useState(false);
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

	const persist = (next: DashboardState) => {
		setDashboard(next);
		if (!saveDashboard(localStorage, next)) {
			toast.warning("Unable to save dashboard layout");
		}
	};

	// Add Card Dialog State
	const [isAddCardOpen, setIsAddCardOpen] = useState(false);

	const handleAddCard = (config: CardConfig) => {
		persist(addCardToDashboard(dashboard, config));
		toast.success(`Added ${config.title || config.entityId}`);
	};

	// --- 2. Map config to Components ---
	const initialCards = useMemo(() => {
		return visibleCardsConfig.map((c) => ({
			id: c.id,
			component: (
				<MemoizedGridCard
					config={c}
					defaultWeatherEntityId={primaryWeatherEntityId}
				/>
			),
		}));
	}, [visibleCardsConfig, primaryWeatherEntityId]);

	const handleDragStop = (newLayout: Layout) => {
		if (!canEditGrid) return;
		persist(updateDashboardLayout(dashboard, currentBreakpoint, newLayout));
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

			<div className="mx-auto max-w-[1800px] pb-28 pl-4 pr-4 pt-4 sm:pl-6 sm:pr-6 md:pb-12 md:pl-[112px] md:pr-6 md:pt-24 lg:pl-[136px] lg:pr-8">
				<div className="mb-6 md:mb-8">
					<h1 className="text-2xl sm:text-3xl md:text-4xl font-light text-white tracking-tight">
						{greetingFor(new Date())},{" "}
						<span className="font-semibold">{user?.name || "Home"}</span>
					</h1>
					<p className="text-white/40 text-base md:text-lg mt-1 font-medium">
						{activeRoom}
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
							card: { id: string; component: React.ReactNode },
							showDragHandle: boolean,
						) => (
							<div className="h-full w-full relative overflow-hidden">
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
										isEditMode && "pointer-events-none",
									)}
									style={{ boxSizing: "border-box" }}
								>
									{card.component}
								</div>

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
										const rect = zoneLayout.find((item) => item.i === card.id);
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
								className="layout"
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
								compactor={verticalCompactor}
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
			<AddCardDialog
				open={isAddCardOpen}
				onOpenChange={setIsAddCardOpen}
				onAddCard={handleAddCard}
			/>
		</div>
	);
}
