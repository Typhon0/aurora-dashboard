import { useStore } from "@hakit/core";
import {
	Check,
	ChevronLeft,
	LayoutGrid,
	type LucideIcon,
	Plus,
	Search,
	X,
} from "lucide-react";
import type React from "react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
	type EntityOption,
	useEntitiesByDomain,
} from "../../hooks/useEntitiesByDomain";
import { useHaDevices } from "../../hooks/useHaDevices";
import {
	CARD_REGISTRY,
	type CardConfig,
	type CardRegistryEntry,
} from "../../lib/cardRegistry";
import {
	type AreaCandidate,
	areasForRoomPicker,
	buildDeviceCatalog,
	type DeviceCandidate,
	devicesForCardType,
	liveEntitySubset,
} from "../../lib/deviceRegistry";
import {
	hubDeviceKeyOf,
	isSmartDisplayPrimaryCandidate,
	suggestedNestHubRelatedIds,
} from "../../lib/roomCellSpecs";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Switch } from "../ui/switch";

export type { CardConfig };

interface AddCardDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onAddCard: (config: CardConfig) => void;
}

type Step = "select-type" | "select-entity" | "select-related";

/** What the second step lists: whole devices, whole rooms, or entities. */
type PickerMode = "devices" | "areas" | "entities";

/**
 * A multi-domain card (e.g. `nest_hub`) can resolve 900+ entities. Rendering
 * them all inside the modal costs a large GPU layer and a ~900-node diff on
 * every keystroke, so only the first page is mounted.
 */
const MAX_VISIBLE_ENTITIES = 60;

/** One pickable row: a device, a room, or an entity of the house. */
const PickerRow: React.FC<{
	icon: LucideIcon;
	title: string;
	subtitle: string;
	onClick: () => void;
	trailing?: React.ReactNode;
}> = ({ icon: Icon, title, subtitle, onClick, trailing }) => (
	<button
		type="button"
		onClick={onClick}
		className="w-full flex items-center gap-3 p-3 rounded-xl border transition-colors text-left group bg-white/5 hover:bg-white/10 border-white/5 hover:border-white/15"
	>
		<div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
			<Icon className="w-5 h-5 text-white/55" />
		</div>
		<div className="flex-1 min-w-0">
			<div className="text-sm font-medium text-white truncate">{title}</div>
			<div className="text-xs text-zinc-500 truncate">{subtitle}</div>
		</div>
		{trailing}
	</button>
);

export const AddCardDialog: React.FC<AddCardDialogProps> = ({
	open,
	onOpenChange,
	onAddCard,
}) => {
	const [step, setStep] = useState<Step>("select-type");
	const [selectedType, setSelectedType] = useState<CardRegistryEntry | null>(
		null,
	);
	const [primaryEntity, setPrimaryEntity] = useState<{
		entityId: string;
		friendlyName: string;
	} | null>(null);
	const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>([]);
	const [selectedRelatedIds, setSelectedRelatedIds] = useState<string[]>([]);
	const [customTitle, setCustomTitle] = useState("");
	const [customSubtitle, setCustomSubtitle] = useState("");
	// A fresh section shows its whole header; each part can be turned off here.
	const [showTitle, setShowTitle] = useState(true);
	const [showSubtitle, setShowSubtitle] = useState(true);
	const [showStatus, setShowStatus] = useState(true);
	const [searchQuery, setSearchQuery] = useState("");
	// A card built from one device opens on the devices of the house: one
	// click, no entity hunting. Everything else keeps the entity list.
	const [pickerMode, setPickerMode] = useState<PickerMode>("entities");
	// Which display the related entities were pre-checked for. A store tick must
	// never re-check what the user just unchecked, so each display is only ever
	// preselected once.
	const preselectedForRef = useRef<string | null>(null);

	const pickingDevices =
		open && step === "select-entity" && pickerMode === "devices";
	const pickingAreas =
		open && step === "select-entity" && pickerMode === "areas";
	// The device and room rows resolve their cells from the live store, which
	// only these two pickers read. The registries themselves are fetched once
	// per connection, when such a picker first opens.
	const { devices, registryEntities, areas } = useHaDevices({
		enabled: pickingDevices || pickingAreas,
	});

	// Only the active step scans its domains: subscribing both lists at once
	// walked ~1,850 entities on every HA `state_changed` event.
	const entityDomains =
		open && step === "select-entity" && pickerMode === "entities"
			? selectedType?.domain || ""
			: "";
	const relatedDomains =
		open && step === "select-related" ? selectedType?.relatedDomain || "" : "";
	const entities = useEntitiesByDomain(entityDomains);
	const relatedEntities = useEntitiesByDomain(relatedDomains);
	const storeOptions = useEntitiesByDomain(
		pickingDevices || pickingAreas ? "*" : "",
	);

	// The pickers only ever read the ids they draw, so the store is narrowed to
	// them: the same primitive signature `useEntitiesByDomain` already owns.
	const liveEntities = useMemo(
		() =>
			liveEntitySubset(
				storeOptions.map((option) => option.entityId),
				useStore.getState().entities ?? {},
			),
		[storeOptions],
	);
	const catalog = useMemo(
		() => buildDeviceCatalog(devices, registryEntities, liveEntities),
		[devices, registryEntities, liveEntities],
	);
	const deviceCandidates = useMemo(
		() =>
			selectedType && pickingDevices
				? devicesForCardType(selectedType, catalog, liveEntities)
				: [],
		[selectedType, pickingDevices, catalog, liveEntities],
	);
	const areaCandidates = useMemo(
		() =>
			pickingAreas
				? areasForRoomPicker(areas, devices, registryEntities, liveEntities)
				: [],
		[pickingAreas, areas, devices, registryEntities, liveEntities],
	);

	/**
	 * The list the dialog draws. A display card only offers what it can be built
	 * from, and its own entities come first in the related step so the rows it
	 * pre-checked are the rows already on screen.
	 */
	const activeList = useMemo<EntityOption[]>(() => {
		const source = step === "select-related" ? relatedEntities : entities;
		if (selectedType?.type !== "nest_hub") return source;

		if (step === "select-entity") {
			const candidates = source.filter((entity) =>
				isSmartDisplayPrimaryCandidate(entity.entityId),
			);
			// A home that publishes no display still lists every entity.
			return candidates.length > 0 ? candidates : source;
		}

		const hubKey = primaryEntity
			? hubDeviceKeyOf(primaryEntity.entityId)
			: undefined;
		const rank = (entity: EntityOption): number =>
			selectedRelatedIds.includes(entity.entityId) ||
			(hubKey !== undefined && hubDeviceKeyOf(entity.entityId) === hubKey) ||
			isSmartDisplayPrimaryCandidate(entity.entityId)
				? 0
				: 1;
		return [...source].sort(
			(a, b) =>
				rank(a) - rank(b) || a.friendlyName.localeCompare(b.friendlyName),
		);
	}, [
		step,
		selectedType,
		primaryEntity,
		selectedRelatedIds,
		entities,
		relatedEntities,
	]);

	// Related entities are only subscribed once the related step opens, so the
	// display's partners are suggested here, on the first list that arrives.
	useEffect(() => {
		if (!open || step !== "select-related") return;
		if (selectedType?.type !== "nest_hub" || !primaryEntity) return;
		if (relatedEntities.length === 0) return;
		if (preselectedForRef.current === primaryEntity.entityId) return;
		preselectedForRef.current = primaryEntity.entityId;
		setSelectedRelatedIds(
			suggestedNestHubRelatedIds(primaryEntity.entityId, relatedEntities),
		);
	}, [open, step, selectedType, primaryEntity, relatedEntities]);

	// Keep the input responsive: the list re-filters on the deferred value.
	const deferredSearch = useDeferredValue(searchQuery);

	const filteredEntities = useMemo(() => {
		const query = deferredSearch.trim().toLowerCase();
		if (!query) return activeList;
		return activeList.filter(
			(e) =>
				String(e.friendlyName ?? "")
					.toLowerCase()
					.includes(query) ||
				String(e.entityId ?? "")
					.toLowerCase()
					.includes(query),
		);
	}, [activeList, deferredSearch]);

	const visibleEntities = useMemo(
		() => filteredEntities.slice(0, MAX_VISIBLE_ENTITIES),
		[filteredEntities],
	);

	// One device row stands for all of its entities, so its ids are searchable
	// too: "cuisine" finds the display through `sensor.cuisine_timers`.
	const filteredDevices = useMemo(() => {
		const query = deferredSearch.trim().toLowerCase();
		if (!query) return deviceCandidates;
		return deviceCandidates.filter(
			(candidate) =>
				candidate.name.toLowerCase().includes(query) ||
				candidate.subtitle.toLowerCase().includes(query) ||
				candidate.entityIds.some((id) => id.toLowerCase().includes(query)),
		);
	}, [deviceCandidates, deferredSearch]);

	const visibleDevices = useMemo(
		() => filteredDevices.slice(0, MAX_VISIBLE_ENTITIES),
		[filteredDevices],
	);

	const filteredAreas = useMemo(() => {
		const query = deferredSearch.trim().toLowerCase();
		if (!query) return areaCandidates;
		return areaCandidates.filter(
			(candidate) =>
				candidate.name.toLowerCase().includes(query) ||
				candidate.areaId.toLowerCase().includes(query),
		);
	}, [areaCandidates, deferredSearch]);

	const visibleAreas = useMemo(
		() => filteredAreas.slice(0, MAX_VISIBLE_ENTITIES),
		[filteredAreas],
	);

	// What the footer note counts: the rows the current picker actually matches.
	const activeMatchCount =
		step === "select-related" || pickerMode === "entities"
			? filteredEntities.length
			: pickerMode === "devices"
				? filteredDevices.length
				: filteredAreas.length;

	const pickerPlaceholder =
		step === "select-entity" && pickerMode === "devices"
			? "Rechercher un appareil..."
			: step === "select-entity" && pickerMode === "areas"
				? "Rechercher une pièce..."
				: "Search entities...";

	const resetState = () => {
		setStep("select-type");
		setSelectedType(null);
		setPrimaryEntity(null);
		setSelectedMultiIds([]);
		setSelectedRelatedIds([]);
		preselectedForRef.current = null;
		setCustomTitle("");
		setCustomSubtitle("");
		setShowTitle(true);
		setShowSubtitle(true);
		setShowStatus(true);
		setSearchQuery("");
		setPickerMode("entities");
	};

	const handleClose = () => {
		resetState();
		onOpenChange(false);
	};

	const emitAndClose = (config: CardConfig) => {
		onAddCard(config);
		handleClose();
	};

	const handleSelectType = (entry: CardRegistryEntry) => {
		if (entry.selectionMode === "none") {
			emitAndClose({
				id: `${entry.type}-${Date.now()}`,
				type: entry.type,
				entityId: entry.type,
				title: entry.label,
				size: entry.defaultSize,
			});
			return;
		}
		setSelectedType(entry);
		setSelectedMultiIds([]);
		setSelectedRelatedIds([]);
		preselectedForRef.current = null;
		setPrimaryEntity(null);
		setCustomTitle(entry.selectionMode === "multi" ? entry.label : "");
		setCustomSubtitle("");
		setShowTitle(true);
		setShowSubtitle(true);
		setShowStatus(true);
		setSearchQuery("");
		setPickerMode(
			entry.type === "area"
				? "areas"
				: entry.deviceSelection === "default"
					? "devices"
					: "entities",
		);
		setStep("select-entity");
	};

	/** One click on a device is the whole card: the dialog closes on it. */
	const handleSelectDevice = (candidate: DeviceCandidate) => {
		if (!selectedType) return;
		emitAndClose({
			id: `${selectedType.type}-${Date.now()}`,
			type: selectedType.type,
			entityId: candidate.primaryEntityId,
			relatedEntityIds: candidate.relatedEntityIds,
			title: candidate.name,
			size: selectedType.defaultSize,
		});
	};

	/** One click on a room builds the whole section, cells included. */
	const handleSelectArea = (candidate: AreaCandidate) => {
		if (!selectedType) return;
		const typedTitle = customTitle.trim();
		const subtitle = customSubtitle.trim();
		emitAndClose({
			id: `area-${candidate.roomKey ?? candidate.areaId}-${Date.now()}`,
			type: "area",
			entityId: candidate.entityId,
			entityIds: candidate.entityIds,
			title:
				typedTitle && typedTitle !== selectedType.label
					? typedTitle
					: candidate.name,
			...(subtitle ? { subtitle } : {}),
			showTitle,
			showSubtitle,
			showStatus,
			...(candidate.roomKey ? { roomKey: candidate.roomKey } : {}),
			...(candidate.cellSpecs ? { cellSpecs: candidate.cellSpecs } : {}),
			...(candidate.statusEntityId
				? { statusEntityId: candidate.statusEntityId }
				: {}),
			...(candidate.targetEntityId
				? { targetEntityId: candidate.targetEntityId }
				: {}),
			size: "tall",
		});
	};

	const handleSelectSingleEntity = (entityId: string, friendlyName: string) => {
		if (!selectedType) return;
		if (selectedType.relatedDomain && entityId) {
			setPrimaryEntity({ entityId, friendlyName });
			setSearchQuery("");
			setStep("select-related");
			return;
		}
		emitAndClose({
			id: `${selectedType.type}-${Date.now()}`,
			type: selectedType.type,
			entityId,
			title: friendlyName || selectedType.label,
			size: selectedType.defaultSize,
		});
	};

	const toggleMultiId = (entityId: string) => {
		setSelectedMultiIds((prev) =>
			prev.includes(entityId)
				? prev.filter((id) => id !== entityId)
				: [...prev, entityId],
		);
	};

	const toggleRelatedId = (entityId: string) => {
		setSelectedRelatedIds((prev) =>
			prev.includes(entityId)
				? prev.filter((id) => id !== entityId)
				: [...prev, entityId],
		);
	};

	const handleConfirmMulti = () => {
		if (!selectedType || selectedMultiIds.length === 0) return;
		const subtitle = customSubtitle.trim();
		const isSection = selectedType.type === "area";
		emitAndClose({
			id: `${selectedType.type}-${Date.now()}`,
			type: selectedType.type,
			entityId: selectedMultiIds[0],
			entityIds: selectedMultiIds,
			title: customTitle.trim() || selectedType.label,
			...(isSection && subtitle ? { subtitle } : {}),
			...(isSection ? { showTitle, showSubtitle, showStatus } : {}),
			size: selectedType.defaultSize,
		});
	};

	const handleConfirmRelated = (skipRelated = false) => {
		if (!selectedType || !primaryEntity) return;
		emitAndClose({
			id: `${selectedType.type}-${Date.now()}`,
			type: selectedType.type,
			entityId: primaryEntity.entityId,
			relatedEntityIds: skipRelated ? [] : selectedRelatedIds,
			title: primaryEntity.friendlyName,
			size: selectedType.defaultSize,
		});
	};

	const handleBack = () => {
		if (step === "select-related") {
			setStep("select-entity");
			setSelectedRelatedIds([]);
			preselectedForRef.current = null;
			setSearchQuery("");
			return;
		}
		resetState();
	};

	return (
		<Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
			<DialogContent
				onOpenAutoFocus={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => e.preventDefault()}
				className="w-[calc(100vw-1.5rem)] bg-zinc-900/95 border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] sm:max-w-[540px] sm:rounded-[32px] p-0 overflow-hidden text-white"
			>
				<DialogHeader className="sr-only">
					<DialogTitle>Add Card</DialogTitle>
					<DialogDescription>
						Select a card type and entity to add to your dashboard
					</DialogDescription>
				</DialogHeader>

				{step === "select-type" && (
					<div className="aurora-fade-panel flex flex-col" data-state="open">
						<div className="px-6 pt-6 pb-4 border-b border-white/5">
							<div className="flex items-center justify-between">
								<h2 className="text-xl font-semibold">Add Card</h2>
								<button
									type="button"
									aria-label="Close"
									onClick={handleClose}
									className="p-2 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
								>
									<X className="w-5 h-5" />
								</button>
							</div>
							<p className="text-sm text-zinc-400 mt-1">Choose a card type</p>
						</div>

						<div className="p-4 sm:p-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[420px] overflow-y-auto [contain:content] will-change-[scroll-position]">
							{CARD_REGISTRY.map((entry) => (
								<button
									key={entry.type}
									type="button"
									onClick={() => handleSelectType(entry)}
									className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/5 hover:border-white/15 transition-colors group"
								>
									<div className="w-11 h-11 rounded-xl bg-white/5 group-hover:bg-white/10 flex items-center justify-center transition-colors">
										<entry.icon className="w-5 h-5 text-white/75 group-hover:text-white transition-colors" />
									</div>
									<span className="text-xs font-medium text-white/75 group-hover:text-white text-center leading-tight transition-colors">
										{entry.label}
									</span>
								</button>
							))}
						</div>
					</div>
				)}

				{step !== "select-type" && selectedType && (
					<div className="aurora-fade-panel flex flex-col" data-state="open">
						<div className="px-6 pt-6 pb-4 border-b border-white/5">
							<div className="flex items-center gap-3">
								<button
									type="button"
									aria-label="Back"
									onClick={handleBack}
									className="p-2 -ml-2 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
								>
									<ChevronLeft className="w-5 h-5" />
								</button>
								<div className="flex-1 min-w-0">
									<h2 className="text-xl font-semibold flex items-center gap-2">
										<selectedType.icon className="w-5 h-5" />
										<span className="truncate">{selectedType.label}</span>
									</h2>
									<p className="text-sm text-zinc-400 mt-0.5 truncate">
										{step === "select-related"
											? `${selectedType.relatedLabel || "Related entities"} (${relatedEntities.length})`
											: pickerMode === "devices"
												? `Sélectionnez un appareil (${deviceCandidates.length})`
												: pickerMode === "areas"
													? `Sélectionnez une pièce (${areaCandidates.length})`
													: selectedType.selectionMode === "multi"
														? `Select one or more entities (${activeList.length} available)`
														: `Select an entity (${activeList.length} available)`}
									</p>
								</div>
							</div>

							{step === "select-entity" &&
								(selectedType.deviceSelection ||
									selectedType.type === "area") && (
									<div
										role="group"
										aria-label="Source des cartes"
										className="mt-3 flex items-center gap-1 rounded-xl bg-white/5 p-1 ring-1 ring-white/10 ring-inset"
									>
										<button
											type="button"
											aria-pressed={pickerMode !== "entities"}
											onClick={() => {
												setPickerMode(
													selectedType.type === "area" ? "areas" : "devices",
												);
												setSearchQuery("");
											}}
											className={cn(
												"flex-1 rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors",
												pickerMode !== "entities"
													? "bg-white/15 text-white"
													: "text-white/60 hover:text-white",
											)}
										>
											{selectedType.type === "area" ? "Pièces HA" : "Appareils"}
										</button>
										<button
											type="button"
											aria-pressed={pickerMode === "entities"}
											onClick={() => {
												setPickerMode("entities");
												setSearchQuery("");
											}}
											className={cn(
												"flex-1 rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors",
												pickerMode === "entities"
													? "bg-white/15 text-white"
													: "text-white/60 hover:text-white",
											)}
										>
											Entités
										</button>
									</div>
								)}

							{step === "select-entity" &&
								selectedType.selectionMode === "multi" && (
									<div className="mt-3 space-y-2">
										<input
											type="text"
											placeholder="Card title..."
											value={customTitle}
											onChange={(e) => setCustomTitle(e.target.value)}
											className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
										/>
										{selectedType.type === "area" && (
											<>
												<input
													type="text"
													aria-label="Sous-titre"
													placeholder="Sous-titre (optionnel)..."
													value={customSubtitle}
													onChange={(e) => setCustomSubtitle(e.target.value)}
													className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
												/>
												<div className="grid grid-cols-3 gap-2">
													{(
														[
															{
																key: "title",
																label: "Titre",
																ariaLabel: "Afficher le titre",
																checked: showTitle,
																onChange: setShowTitle,
															},
															{
																key: "subtitle",
																label: "Sous-titre",
																ariaLabel: "Afficher le sous-titre",
																checked: showSubtitle,
																onChange: setShowSubtitle,
															},
															{
																key: "status",
																label: "Info",
																ariaLabel: "Afficher l'info",
																checked: showStatus,
																onChange: setShowStatus,
															},
														] as const
													).map((toggle) => (
														<div
															key={toggle.key}
															className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-2.5 py-2 ring-1 ring-white/10 ring-inset"
														>
															<span className="text-[11px] font-medium text-white/70">
																{toggle.label}
															</span>
															<Switch
																checked={toggle.checked}
																onCheckedChange={toggle.onChange}
																aria-label={toggle.ariaLabel}
															/>
														</div>
													))}
												</div>
											</>
										)}
									</div>
								)}

							<div className="relative mt-3">
								<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
								<input
									type="text"
									placeholder={pickerPlaceholder}
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
								/>
							</div>
						</div>

						<div className="p-4 max-h-[340px] overflow-y-auto space-y-2 [contain:content]">
							{step === "select-entity" && selectedType.optionalEntity && (
								<button
									type="button"
									onClick={() =>
										handleSelectSingleEntity("", selectedType.label)
									}
									className="w-full flex items-center justify-between p-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/25 text-left transition-colors"
								>
									<div>
										<div className="text-sm font-medium text-blue-200">
											Add without linking an entity
										</div>
										<div className="text-xs text-blue-300/70">
											Uses default standalone mode
										</div>
									</div>
									<Plus className="w-4 h-4 text-blue-300" />
								</button>
							)}

							{pickerMode === "devices" && step === "select-entity" ? (
								filteredDevices.length === 0 ? (
									<div className="text-center py-8 text-zinc-500">
										{searchQuery
											? "Aucun appareil ne correspond à votre recherche"
											: "Aucun appareil détecté — l'onglet Entités liste toutes les entités"}
									</div>
								) : (
									visibleDevices.map((candidate) => (
										<PickerRow
											key={candidate.deviceId}
											icon={selectedType.icon}
											title={candidate.name}
											subtitle={candidate.subtitle}
											onClick={() => handleSelectDevice(candidate)}
											trailing={
												<Plus className="w-4 h-4 shrink-0 text-zinc-500 group-hover:text-blue-400 transition-colors" />
											}
										/>
									))
								)
							) : pickerMode === "areas" && step === "select-entity" ? (
								filteredAreas.length === 0 ? (
									<div className="text-center py-8 text-zinc-500">
										{searchQuery
											? "Aucune pièce ne correspond à votre recherche"
											: "Aucune pièce détectée — l'onglet Entités liste toutes les entités"}
									</div>
								) : (
									visibleAreas.map((candidate) => (
										<PickerRow
											key={candidate.areaId}
											icon={LayoutGrid}
											title={candidate.name}
											subtitle={candidate.subtitle}
											onClick={() => handleSelectArea(candidate)}
											trailing={
												<Plus className="w-4 h-4 shrink-0 text-zinc-500 group-hover:text-blue-400 transition-colors" />
											}
										/>
									))
								)
							) : filteredEntities.length === 0 ? (
								<div className="text-center py-8 text-zinc-500">
									{searchQuery
										? "No entities match your search"
										: "No entities found for this domain"}
								</div>
							) : (
								visibleEntities.map((entity) => {
									const isMulti =
										step === "select-related" ||
										selectedType.selectionMode === "multi";
									const selectedSet =
										step === "select-related"
											? selectedRelatedIds
											: selectedMultiIds;
									const isSelected = selectedSet.includes(entity.entityId);

									return (
										<button
											key={entity.entityId}
											type="button"
											onClick={() => {
												if (step === "select-related") {
													toggleRelatedId(entity.entityId);
												} else if (selectedType.selectionMode === "multi") {
													toggleMultiId(entity.entityId);
												} else {
													handleSelectSingleEntity(
														entity.entityId,
														entity.friendlyName,
													);
												}
											}}
											className={cn(
												"w-full flex items-center gap-3 p-3 rounded-xl border transition-colors text-left group",
												isSelected
													? "bg-blue-500/15 border-blue-500/40"
													: "bg-white/5 hover:bg-white/10 border-white/5 hover:border-white/15",
											)}
										>
											<div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
												{isMulti && isSelected ? (
													<Check className="w-5 h-5 text-blue-400" />
												) : (
													<selectedType.icon className="w-5 h-5 text-white/55" />
												)}
											</div>
											<div className="flex-1 min-w-0">
												<div className="text-sm font-medium text-white truncate">
													{entity.friendlyName}
												</div>
												<div className="text-xs text-zinc-500 truncate">
													{entity.entityId}
												</div>
											</div>
											<div className="text-xs text-zinc-400 capitalize">
												{entity.state}
											</div>
											{!isMulti && (
												<Plus className="w-4 h-4 text-zinc-500 group-hover:text-blue-400 transition-colors" />
											)}
										</button>
									);
								})
							)}
						</div>

						{activeMatchCount > MAX_VISIBLE_ENTITIES && (
							<p className="px-6 pt-1 pb-3 text-[11px] text-zinc-500">
								Affichage de {MAX_VISIBLE_ENTITIES} résultats sur{" "}
								{activeMatchCount} — affinez la recherche
							</p>
						)}

						{(step === "select-related" ||
							(pickerMode === "entities" &&
								selectedType.selectionMode === "multi")) && (
							<div className="px-6 py-4 border-t border-white/5 flex items-center justify-between gap-3 bg-zinc-950/60">
								{step === "select-related" ? (
									<>
										<button
											type="button"
											onClick={() => handleConfirmRelated(true)}
											className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-zinc-300 transition-colors"
										>
											Skip
										</button>
										<button
											type="button"
											onClick={() => handleConfirmRelated(false)}
											className="px-5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-sm font-medium text-white transition-colors"
										>
											Add Card ({selectedRelatedIds.length} linked)
										</button>
									</>
								) : (
									<>
										<span className="text-xs text-zinc-400">
											{selectedMultiIds.length} selected
										</span>
										<button
											type="button"
											disabled={selectedMultiIds.length === 0}
											onClick={handleConfirmMulti}
											className="px-5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-40 disabled:pointer-events-none text-sm font-medium text-white transition-colors"
										>
											Add Card
										</button>
									</>
								)}
							</div>
						)}
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
};
