import { Check, ChevronLeft, Plus, Search, X } from "lucide-react";
import type React from "react";
import { useMemo, useState } from "react";
import { useEntitiesByDomain } from "../../hooks/useEntitiesByDomain";
import {
	CARD_REGISTRY,
	type CardConfig,
	type CardRegistryEntry,
} from "../../lib/cardRegistry";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";

export type { CardConfig };

interface AddCardDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onAddCard: (config: CardConfig) => void;
}

type Step = "select-type" | "select-entity" | "select-related";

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
	const [searchQuery, setSearchQuery] = useState("");

	const entities = useEntitiesByDomain(selectedType?.domain || "");
	const relatedEntities = useEntitiesByDomain(
		selectedType?.relatedDomain || "",
	);

	const activeList = step === "select-related" ? relatedEntities : entities;

	const filteredEntities = useMemo(() => {
		if (!searchQuery.trim()) return activeList;
		const query = searchQuery.toLowerCase();
		return activeList.filter(
			(e) =>
				e.friendlyName.toLowerCase().includes(query) ||
				e.entityId.toLowerCase().includes(query),
		);
	}, [activeList, searchQuery]);

	const resetState = () => {
		setStep("select-type");
		setSelectedType(null);
		setPrimaryEntity(null);
		setSelectedMultiIds([]);
		setSelectedRelatedIds([]);
		setCustomTitle("");
		setSearchQuery("");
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
		setPrimaryEntity(null);
		setCustomTitle(entry.selectionMode === "multi" ? entry.label : "");
		setSearchQuery("");
		setStep("select-entity");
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
		emitAndClose({
			id: `${selectedType.type}-${Date.now()}`,
			type: selectedType.type,
			entityId: selectedMultiIds[0],
			entityIds: selectedMultiIds,
			title: customTitle.trim() || selectedType.label,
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
											: selectedType.selectionMode === "multi"
												? `Select one or more entities (${entities.length} available)`
												: `Select an entity (${entities.length} available)`}
									</p>
								</div>
							</div>

							{step === "select-entity" &&
								selectedType.selectionMode === "multi" && (
									<div className="mt-3">
										<input
											type="text"
											placeholder="Card title..."
											value={customTitle}
											onChange={(e) => setCustomTitle(e.target.value)}
											className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
										/>
									</div>
								)}

							<div className="relative mt-3">
								<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
								<input
									type="text"
									placeholder="Search entities..."
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
								/>
							</div>
						</div>

						<div className="p-4 max-h-[340px] overflow-y-auto space-y-2 [contain:content] will-change-[scroll-position]">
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

							{filteredEntities.length === 0 ? (
								<div className="text-center py-8 text-zinc-500">
									{searchQuery
										? "No entities match your search"
										: "No entities found for this domain"}
								</div>
							) : (
								filteredEntities.map((entity) => {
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

						{(selectedType.selectionMode === "multi" ||
							step === "select-related") && (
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
