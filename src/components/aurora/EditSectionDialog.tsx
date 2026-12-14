import { useStore } from "@hakit/core";
import { RefreshCw, Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useEntitiesByDomain } from "../../hooks/useEntitiesByDomain";
import { useHaDevices } from "../../hooks/useHaDevices";
import type { CardConfig } from "../../lib/cardRegistry";
import { rebuildRoomSectionFromEntities } from "../../lib/dashboardBuilder";
import {
	roomKeyForCard,
	type SectionCardPatch,
} from "../../lib/dashboardStorage";
import {
	buildDeviceCatalog,
	liveEntitySubset,
	usefulEntityIdsForSection,
} from "../../lib/deviceRegistry";
import {
	resolveRoomCells,
	toCellSpecRecord,
	vehicleRoomCells,
} from "../../lib/roomCellSpecs";
import { cn } from "../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Switch } from "../ui/switch";

/** The two linkable readings of a section: a planning and what it drives. */
const PLANNING_DOMAINS = ["schedule", "input_boolean"];
const TARGET_DOMAINS = ["sensor", "climate", "number", "input_number"];

/**
 * One house can expose 900 entities. The dialog searches the whole store, so
 * only the first page of matches is mounted: a bigger list is a big diff on
 * every keystroke for no gain on a kiosk.
 */
const MAX_SUGGESTIONS = 30;

/** A device list the user has not searched yet stays a short menu. */
const IDLE_DEVICE_ROWS = 6;

/** What the mini-picker adds: whole devices, or one entity at a time. */
type SectionPickerMode = "devices" | "entities";

const fieldClass =
	"w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-blue-500/50";

/** A compact pill: `button` inside, so the row itself never becomes a control. */
const pillClass =
	"flex max-w-full items-center gap-1 rounded-full bg-white/10 py-0.5 pr-1 pl-2.5 text-[11px] font-medium text-white/80 ring-1 ring-white/10 ring-inset";

const ghostButtonClass =
	"flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-[11px] font-medium text-white/70 ring-1 ring-white/10 ring-inset transition-colors hover:bg-white/10 hover:text-white";

function ToggleRow({
	label,
	checked,
	onCheckedChange,
}: {
	label: string;
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
}) {
	return (
		<div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10 ring-inset">
			<span className="text-xs font-medium text-white/70">{label}</span>
			<Switch
				checked={checked}
				onCheckedChange={onCheckedChange}
				aria-label={label}
			/>
		</div>
	);
}

function EntitySelect({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: string;
	options: { entityId: string; friendlyName: string }[];
	onChange: (value: string) => void;
}) {
	// A saved link can point at an entity this home no longer exposes: keep it
	// visible so opening and saving the dialog never silently unlinks it.
	const orphan = value !== "" && !options.some((o) => o.entityId === value);
	return (
		<select
			aria-label={label}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			className={fieldClass}
		>
			<option value="" className="bg-zinc-900">
				Aucun
			</option>
			{orphan ? (
				<option value={value} className="bg-zinc-900">
					{value}
				</option>
			) : null}
			{options.map((option) => (
				<option
					key={option.entityId}
					value={option.entityId}
					className="bg-zinc-900"
				>
					{option.friendlyName}
				</option>
			))}
		</select>
	);
}

export function EditSectionDialog({
	open,
	onOpenChange,
	card,
	onSave,
	onApplyVisibilityToAll,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	card: CardConfig | null;
	onSave: (cardId: string, patch: SectionCardPatch) => void;
	onApplyVisibilityToAll: (
		visibility: Pick<CardConfig, "showTitle" | "showSubtitle" | "showStatus">,
	) => void;
}) {
	const [title, setTitle] = useState("");
	const [subtitle, setSubtitle] = useState("");
	const [showTitle, setShowTitle] = useState(true);
	const [showSubtitle, setShowSubtitle] = useState(true);
	const [showStatus, setShowStatus] = useState(true);
	const [statusEntityId, setStatusEntityId] = useState("");
	const [targetEntityId, setTargetEntityId] = useState("");
	const [entityIds, setEntityIds] = useState<string[]>([]);
	const [relatedEntityIds, setRelatedEntityIds] = useState<string[]>([]);
	const [searchQuery, setSearchQuery] = useState("");
	const [resyncNote, setResyncNote] = useState("");
	// A section is usually built from appliances: whole devices first, the
	// entity list one tab away.
	const [pickerMode, setPickerMode] = useState<SectionPickerMode>("devices");

	const { devices, registryEntities } = useHaDevices({ enabled: open });
	const planningOptions = useEntitiesByDomain(PLANNING_DOMAINS);
	const targetOptions = useEntitiesByDomain(TARGET_DOMAINS);
	// The whole store is only subscribed while the dialog is open: a closed
	// editor must cost nothing on a wall tablet.
	const allEntities = useEntitiesByDomain(open ? "*" : "");

	// The device picker reads the store through the same signature, narrowed to
	// the ids it draws so a composite cell can still resolve on save.
	const liveEntities = useMemo(
		() =>
			liveEntitySubset(
				allEntities.map((option) => option.entityId),
				useStore.getState().entities ?? {},
			),
		[allEntities],
	);
	const catalog = useMemo(
		() => buildDeviceCatalog(devices, registryEntities, liveEntities),
		[devices, registryEntities, liveEntities],
	);

	// `undefined` means "shown": a dashboard saved before the flags existed
	// must open with every switch on.
	useEffect(() => {
		if (!card || !open) return;
		setTitle(card.title ?? "");
		setSubtitle(card.subtitle ?? "");
		setShowTitle(card.showTitle !== false);
		setShowSubtitle(card.showSubtitle !== false);
		setShowStatus(card.showStatus !== false);
		setStatusEntityId(card.statusEntityId ?? "");
		setTargetEntityId(card.targetEntityId ?? "");
		setEntityIds(
			card.entityIds?.length
				? [...card.entityIds]
				: card.entityId
					? [card.entityId]
					: [],
		);
		setRelatedEntityIds(
			card.relatedEntityIds ? [...card.relatedEntityIds] : [],
		);
		setSearchQuery("");
		setResyncNote("");
		setPickerMode("devices");
	}, [card, open]);

	// The list is the store's own `attributes.friendly_name` (falling back to
	// the id), so chips keep reading right when Home Assistant renames an
	// entity while the dialog is open.
	const nameOf = useMemo(() => {
		const names = new Map<string, string>();
		for (const option of allEntities) {
			names.set(option.entityId, option.friendlyName || option.entityId);
		}
		return (entityId: string) => names.get(entityId) ?? entityId;
	}, [allEntities]);

	const deferredSearch = useDeferredValue(searchQuery);

	const suggestions = useMemo(() => {
		const query = deferredSearch.trim().toLowerCase();
		if (!query) return [];
		const taken = new Set(entityIds);
		return allEntities
			.filter((option) => !taken.has(option.entityId))
			.filter(
				(option) =>
					option.friendlyName.toLowerCase().includes(query) ||
					option.entityId.toLowerCase().includes(query),
			)
			.slice(0, MAX_SUGGESTIONS);
	}, [allEntities, deferredSearch, entityIds]);

	// One device row carries every entity the resolver needs: a display brings
	// its countdowns and its player, a fridge its probe and its door.
	const deviceSuggestions = useMemo(() => {
		if (!open || pickerMode !== "devices") return [];
		const query = deferredSearch.trim().toLowerCase();
		const taken = new Set(entityIds);
		const available: { groupId: string; name: string; entityIds: string[] }[] =
			[];
		for (const group of catalog) {
			const ids = usefulEntityIdsForSection(group, liveEntities).filter(
				(id) => !taken.has(id),
			);
			if (ids.length === 0) continue;
			if (
				query &&
				!group.name.toLowerCase().includes(query) &&
				!group.entityIds.some((id) => id.toLowerCase().includes(query))
			) {
				continue;
			}
			available.push({ groupId: group.id, name: group.name, entityIds: ids });
		}
		return available.slice(0, query ? MAX_SUGGESTIONS : IDLE_DEVICE_ROWS);
	}, [open, pickerMode, catalog, liveEntities, entityIds, deferredSearch]);

	if (!card) return null;
	const close = () => onOpenChange(false);
	const roomKey = roomKeyForCard(card);

	const addEntities = (ids: string[]) => {
		setEntityIds((prev) => [
			...prev,
			...ids.filter((entityId) => !prev.includes(entityId)),
		]);
		setSearchQuery("");
		setResyncNote("");
	};

	const addEntity = (entityId: string) => addEntities([entityId]);

	// Removing the last entity would leave a section with nothing to draw: the
	// room resync is the way back from an empty section.
	const removeEntity = (entityId: string) => {
		setEntityIds((prev) =>
			prev.length <= 1 ? prev : prev.filter((id) => id !== entityId),
		);
		setResyncNote("");
	};

	const handleResync = () => {
		if (!roomKey) return;
		const stored = useStore.getState().entities ?? {};
		const rebuilt = rebuildRoomSectionFromEntities(roomKey, stored);
		if (!rebuilt) {
			setResyncNote("Aucune entité Home Assistant pour cette pièce.");
			return;
		}
		setEntityIds(rebuilt.entityIds?.length ? [...rebuilt.entityIds] : []);
		setStatusEntityId(rebuilt.statusEntityId ?? "");
		setTargetEntityId(rebuilt.targetEntityId ?? "");
		setRelatedEntityIds(rebuilt.relatedEntityIds ?? []);
		setResyncNote(
			`${rebuilt.entityIds?.length ?? 0} entité(s) relue(s) depuis HA.`,
		);
	};

	const handleSave = () => {
		const stored = useStore.getState().entities ?? {};
		// A section emptied by extracting its last tile stays empty: it is a
		// target to drop a card back into, not an entity called "".
		const sectionIds =
			entityIds.length > 0 ? entityIds : card.entityId ? [card.entityId] : [];
		// Resolve again from the ids being saved, so an entity added by hand
		// picks up the composite cell the room resolver gives it: adding
		// `sensor.cuisine_timers` to Cuisine yields the whole `nest_hub` cell.
		const specs = [
			...resolveRoomCells(roomKey, sectionIds, stored),
			...vehicleRoomCells(stored)
				.filter((cell) => cell.roomKey === roomKey)
				.map((cell) => cell.spec),
		];
		onSave(card.id, {
			title: title.trim(),
			subtitle: subtitle.trim(),
			showTitle,
			showSubtitle,
			showStatus,
			statusEntityId,
			targetEntityId,
			entityIds: sectionIds,
			entityId: sectionIds[0] ?? "",
			cellSpecs: toCellSpecRecord(specs),
			relatedEntityIds,
		});
		close();
	};

	const handleApplyToAll = () => {
		onApplyVisibilityToAll({ showTitle, showSubtitle, showStatus });
		close();
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				onOpenAutoFocus={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => e.preventDefault()}
				className="w-[calc(100vw-1.5rem)] max-h-[85vh] gap-0 overflow-y-auto rounded-[28px] border border-white/10 bg-zinc-900/95 p-4 ring-1 ring-white/10 ring-inset [contain:content] will-change-[scroll-position] sm:max-w-[480px] sm:p-6"
			>
				<DialogHeader className="mb-4 text-left">
					<DialogTitle className="text-lg font-bold text-white">
						Configurer la section
					</DialogTitle>
					<DialogDescription className="text-[11px] text-white/40">
						Titre, sous-titre, entités et informations affichés par la section.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4">
					<div className="space-y-2">
						<label
							htmlFor="section-title"
							className="block text-xs font-medium text-white/60"
						>
							Titre
						</label>
						<input
							id="section-title"
							type="text"
							value={title}
							onChange={(event) => setTitle(event.target.value)}
							placeholder="Titre de la section..."
							className={fieldClass}
						/>
						<ToggleRow
							label="Afficher le titre"
							checked={showTitle}
							onCheckedChange={setShowTitle}
						/>
					</div>

					<div className="space-y-2">
						<label
							htmlFor="section-subtitle"
							className="block text-xs font-medium text-white/60"
						>
							Sous-titre
						</label>
						<input
							id="section-subtitle"
							type="text"
							value={subtitle}
							onChange={(event) => setSubtitle(event.target.value)}
							placeholder="Sous-titre (optionnel)..."
							className={fieldClass}
						/>
						<ToggleRow
							label="Afficher le sous-titre"
							checked={showSubtitle}
							onCheckedChange={setShowSubtitle}
						/>
					</div>

					<div className="space-y-2">
						<span className="block text-xs font-medium text-white/60">
							Info consigne / planning
						</span>
						<ToggleRow
							label="Afficher l'info"
							checked={showStatus}
							onCheckedChange={setShowStatus}
						/>
						<EntitySelect
							label="Planning"
							value={statusEntityId}
							options={planningOptions}
							onChange={setStatusEntityId}
						/>
						<EntitySelect
							label="Consigne / Cible"
							value={targetEntityId}
							options={targetOptions}
							onChange={setTargetEntityId}
						/>
					</div>

					<div className="space-y-2">
						<div className="flex items-center justify-between gap-2">
							<span className="block text-xs font-medium text-white/60">
								Entités de la section
							</span>
							<div
								role="group"
								aria-label="Mode d'ajout"
								className="flex items-center gap-0.5 rounded-lg bg-white/5 p-0.5 ring-1 ring-white/10 ring-inset"
							>
								<button
									type="button"
									aria-pressed={pickerMode === "devices"}
									onClick={() => {
										setPickerMode("devices");
										setSearchQuery("");
									}}
									className={cn(
										"rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
										pickerMode === "devices"
											? "bg-white/15 text-white"
											: "text-white/50 hover:text-white",
									)}
								>
									Appareils
								</button>
								<button
									type="button"
									aria-pressed={pickerMode === "entities"}
									onClick={() => {
										setPickerMode("entities");
										setSearchQuery("");
									}}
									className={cn(
										"rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
										pickerMode === "entities"
											? "bg-white/15 text-white"
											: "text-white/50 hover:text-white",
									)}
								>
									Entités
								</button>
							</div>
						</div>
						<div className="max-h-32 overflow-y-auto rounded-xl bg-white/5 p-2 ring-1 ring-white/10 ring-inset [contain:content]">
							{entityIds.length === 0 ? (
								<p className="px-1 py-1 text-[11px] text-white/30">
									Aucune entité.
								</p>
							) : (
								<ul className="flex flex-wrap gap-1.5">
									{entityIds.map((entityId) => (
										<li key={entityId} className="min-w-0">
											<span className={pillClass}>
												<span className="max-w-[10rem] truncate">
													{nameOf(entityId)}
												</span>
												<button
													type="button"
													onClick={() => removeEntity(entityId)}
													disabled={entityIds.length <= 1}
													aria-label={`Retirer ${nameOf(entityId)}`}
													className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-30"
												>
													<X className="h-3 w-3" aria-hidden="true" />
												</button>
											</span>
										</li>
									))}
								</ul>
							)}
						</div>

						<div className="relative">
							<Search
								className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-white/30"
								aria-hidden="true"
							/>
							<input
								id="section-entity-search"
								type="text"
								value={searchQuery}
								onChange={(event) => setSearchQuery(event.target.value)}
								aria-label={
									pickerMode === "devices"
										? "Ajouter un appareil à la section"
										: "Ajouter une entité à la section"
								}
								placeholder={
									pickerMode === "devices"
										? "Ajouter un appareil à la section..."
										: "Ajouter une entité à la section..."
								}
								className={cn(fieldClass, "pl-9")}
							/>
						</div>

						{pickerMode === "devices" ? (
							deviceSuggestions.length > 0 ? (
								<ul className="max-h-40 overflow-y-auto rounded-xl bg-white/5 p-1 ring-1 ring-white/10 ring-inset [contain:content]">
									{deviceSuggestions.map((suggestion) => (
										<li key={suggestion.groupId}>
											<button
												type="button"
												onClick={() => addEntities(suggestion.entityIds)}
												className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-white/75 transition-colors hover:bg-white/10 hover:text-white"
											>
												<span className="truncate">{suggestion.name}</span>{" "}
												<span className="shrink-0 text-[10px] text-white/30">
													{suggestion.entityIds.length} entité
													{suggestion.entityIds.length > 1 ? "s" : ""}
												</span>
											</button>
										</li>
									))}
								</ul>
							) : (
								<p className="px-1 py-1 text-[11px] text-white/30">
									{searchQuery
										? "Aucun appareil ne correspond."
										: "Aucun appareil détecté — utilisez l'onglet Entités."}
								</p>
							)
						) : suggestions.length > 0 ? (
							<ul className="max-h-40 overflow-y-auto rounded-xl bg-white/5 p-1 ring-1 ring-white/10 ring-inset [contain:content]">
								{suggestions.map((option) => (
									<li key={option.entityId}>
										<button
											type="button"
											onClick={() => addEntity(option.entityId)}
											className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-white/75 transition-colors hover:bg-white/10 hover:text-white"
										>
											<span className="truncate">{option.friendlyName}</span>
											<span className="shrink-0 text-[10px] text-white/30">
												{option.entityId.split(".")[0]}
											</span>
										</button>
									</li>
								))}
							</ul>
						) : null}

						{roomKey ? (
							<div className="flex flex-wrap items-center gap-2">
								<button
									type="button"
									onClick={handleResync}
									className={ghostButtonClass}
								>
									<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
									Resynchroniser depuis HA
								</button>
								{resyncNote ? (
									<span className="text-[10px] text-white/40">
										{resyncNote}
									</span>
								) : null}
							</div>
						) : null}
					</div>
				</div>

				<DialogFooter className="mt-4 gap-2 sm:justify-between">
					<button
						type="button"
						onClick={handleApplyToAll}
						className="rounded-xl bg-white/5 px-3 py-2 text-[11px] font-medium text-white/70 ring-1 ring-white/10 ring-inset transition-colors hover:bg-white/10 hover:text-white"
					>
						Appliquer la visibilité à toutes les sections
					</button>
					<div className="flex items-center justify-end gap-2">
						<button
							type="button"
							onClick={close}
							className="rounded-xl px-4 py-2 text-sm text-white/60 transition-colors hover:bg-white/5 hover:text-white"
						>
							Annuler
						</button>
						<button
							type="button"
							onClick={handleSave}
							className="rounded-xl bg-blue-500 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-400"
						>
							Enregistrer
						</button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
