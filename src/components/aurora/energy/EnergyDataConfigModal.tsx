import type { EntityName } from "@hakit/core";
import { Flame, Plus, Search, Sun, Trash2, Wallet, Zap } from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useEntitiesByDomain } from "../../../hooks/useEntitiesByDomain";
import type { EnergyConfig } from "../../../lib/energyConfig";
import { cn } from "../../../lib/utils";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../../ui/dialog";

interface EnergyDataConfigModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	config: EnergyConfig;
	onSave: (next: EnergyConfig) => void;
}

export function EnergyDataConfigModal({
	open,
	onOpenChange,
	config,
	onSave,
}: EnergyDataConfigModalProps) {
	const [activeTab, setActiveTab] = useState<"sources" | "devices" | "tariffs">(
		"sources",
	);
	const [draft, setDraft] = useState<EnergyConfig>(config);
	const [searchQuery, setSearchQuery] = useState("");

	useEffect(() => {
		if (open) setDraft(config);
	}, [open, config]);

	const sensorOptions = useEntitiesByDomain("sensor");

	const filteredDevices = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return sensorOptions;
		return sensorOptions.filter(
			(s) =>
				s.friendlyName.toLowerCase().includes(q) ||
				s.entityId.toLowerCase().includes(q),
		);
	}, [sensorOptions, searchQuery]);

	const toggleDevice = (entityId: EntityName) => {
		setDraft((prev) => ({
			...prev,
			deviceEntities: prev.deviceEntities.includes(entityId)
				? prev.deviceEntities.filter((id) => id !== entityId)
				: [...prev.deviceEntities, entityId],
		}));
	};

	const handleSave = () => {
		onSave(draft);
		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				onOpenAutoFocus={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => e.preventDefault()}
				className="z-[60] bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/5 shadow-2xl sm:max-w-[700px] sm:rounded-[32px] p-0 overflow-hidden gap-0"
			>
				<DialogHeader className="sr-only">
					<DialogTitle>Energy Data Configuration</DialogTitle>
					<DialogDescription>
						Configure Home Assistant energy sensors and tariffs
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col h-[620px]">
					<div className="px-8 py-6 border-b border-white/5 flex items-center justify-between bg-white/[0.02]">
						<div>
							<h2 className="text-xl font-light text-white tracking-tight">
								Energy Configuration
							</h2>
							<p className="text-xs text-zinc-400 mt-1">
								Link real Home Assistant sensors and utility tariffs
							</p>
						</div>

						<div className="flex p-1 rounded-full bg-white/5 border border-white/5">
							{(["sources", "devices", "tariffs"] as const).map((tab) => (
								<button
									type="button"
									key={tab}
									onClick={() => setActiveTab(tab)}
									className={cn(
										"px-4 py-1.5 rounded-full text-xs font-medium capitalize transition-all",
										activeTab === tab
											? "bg-white/10 text-white shadow-sm"
											: "text-zinc-500 hover:text-zinc-300",
									)}
								>
									{tab}
								</button>
							))}
						</div>
					</div>

					<div className="flex-1 p-8 overflow-y-auto custom-scrollbar">
						{activeTab === "sources" && (
							<div className="space-y-5">
								<SourceSelect
									label="Grid Power (W / kW)"
									icon={<Zap className="w-5 h-5 text-blue-400" />}
									value={draft.gridPowerEntity ?? ""}
									options={sensorOptions}
									onChange={(val) =>
										setDraft((d) => ({
											...d,
											gridPowerEntity: val ? (val as EntityName) : undefined,
										}))
									}
								/>
								<SourceSelect
									label="Grid Energy (kWh / Wh)"
									icon={<Zap className="w-5 h-5 text-indigo-400" />}
									value={draft.gridEnergyEntity ?? ""}
									options={sensorOptions}
									onChange={(val) =>
										setDraft((d) => ({
											...d,
											gridEnergyEntity: val ? (val as EntityName) : undefined,
										}))
									}
								/>
								<SourceSelect
									label="Solar Power (W / kW)"
									icon={<Sun className="w-5 h-5 text-emerald-400" />}
									value={draft.solarPowerEntity ?? ""}
									options={sensorOptions}
									onChange={(val) =>
										setDraft((d) => ({
											...d,
											solarPowerEntity: val ? (val as EntityName) : undefined,
										}))
									}
								/>
								<SourceSelect
									label="Gas Meter"
									icon={<Flame className="w-5 h-5 text-amber-400" />}
									value={draft.gasEntity ?? ""}
									options={sensorOptions}
									onChange={(val) =>
										setDraft((d) => ({
											...d,
											gasEntity: val ? (val as EntityName) : undefined,
										}))
									}
								/>
							</div>
						)}

						{activeTab === "devices" && (
							<div className="space-y-4">
								<div className="relative">
									<Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
									<input
										type="text"
										value={searchQuery}
										onChange={(e) => setSearchQuery(e.target.value)}
										placeholder="Search Home Assistant sensors..."
										className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/50"
									/>
								</div>

								{filteredDevices.length === 0 ? (
									<div className="py-12 text-center text-xs text-zinc-500">
										No matching sensor entities found.
									</div>
								) : (
									<div className="space-y-2">
										{filteredDevices.map((sensor) => {
											const entityId = sensor.entityId as EntityName;
											const selected = draft.deviceEntities.includes(entityId);
											return (
												<button
													type="button"
													key={sensor.entityId}
													onClick={() => toggleDevice(entityId)}
													className={cn(
														"w-full p-3 rounded-xl border flex items-center justify-between text-left transition-colors",
														selected
															? "bg-blue-500/15 border-blue-500/40"
															: "bg-white/[0.03] border-white/5 hover:bg-white/[0.06]",
													)}
												>
													<div>
														<div className="text-sm font-medium text-white">
															{sensor.friendlyName}
														</div>
														<div className="text-xs text-zinc-500">
															{sensor.entityId} • {sensor.state}
														</div>
													</div>
													{selected ? (
														<Trash2 className="w-4 h-4 text-rose-400" />
													) : (
														<Plus className="w-4 h-4 text-zinc-400" />
													)}
												</button>
											);
										})}
									</div>
								)}
							</div>
						)}

						{activeTab === "tariffs" && (
							<div className="space-y-5">
								<div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-4">
									<div className="flex items-center gap-2 text-sm font-medium text-white">
										<Wallet className="w-4 h-4 text-emerald-400" />
										<span>Rates & Monthly Budget</span>
									</div>

									<label className="block space-y-1">
										<span className="text-xs text-zinc-400">
											Currency Symbol
										</span>
										<input
											type="text"
											value={draft.currency}
											onChange={(e) =>
												setDraft((d) => ({ ...d, currency: e.target.value }))
											}
											className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white"
										/>
									</label>

									<label className="block space-y-1">
										<span className="text-xs text-zinc-400">
											Electricity Rate ({draft.currency}/kWh)
										</span>
										<input
											type="number"
											step="0.01"
											min="0"
											value={draft.electricityRate}
											onChange={(e) =>
												setDraft((d) => ({
													...d,
													electricityRate: Number(e.target.value) || 0,
												}))
											}
											className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white"
										/>
									</label>

									<label className="block space-y-1">
										<span className="text-xs text-zinc-400">
											Gas Rate ({draft.currency}/unit)
										</span>
										<input
											type="number"
											step="0.01"
											min="0"
											value={draft.gasRate}
											onChange={(e) =>
												setDraft((d) => ({
													...d,
													gasRate: Number(e.target.value) || 0,
												}))
											}
											className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white"
										/>
									</label>

									<label className="block space-y-1">
										<span className="text-xs text-zinc-400">
											Monthly Budget ({draft.currency})
										</span>
										<input
											type="number"
											step="1"
											min="0"
											value={draft.monthlyBudget}
											onChange={(e) =>
												setDraft((d) => ({
													...d,
													monthlyBudget: Number(e.target.value) || 0,
												}))
											}
											className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-white"
										/>
									</label>
								</div>
							</div>
						)}
					</div>

					<div className="px-8 py-4 border-t border-white/5 bg-black/20 flex justify-end gap-3">
						<button
							type="button"
							onClick={() => onOpenChange(false)}
							className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-white transition-colors"
						>
							Cancel
						</button>
						<button
							type="button"
							onClick={handleSave}
							className="px-5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-semibold transition-colors"
						>
							Save Configuration
						</button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}

function SourceSelect({
	label,
	icon,
	value,
	options,
	onChange,
}: {
	label: string;
	icon: React.ReactNode;
	value: string;
	options: Array<{ entityId: string; friendlyName: string; state: string }>;
	onChange: (value: string) => void;
}) {
	return (
		<div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-between gap-4">
			<div className="flex items-center gap-3">
				<div className="p-2.5 rounded-xl bg-white/5">{icon}</div>
				<span className="text-sm font-medium text-white">{label}</span>
			</div>
			<select
				aria-label={label}
				value={value}
				onChange={(e) => onChange(e.target.value)}
				className="w-64 px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white focus:outline-none focus:border-blue-500/50"
			>
				<option value="">Not configured</option>
				{options.map((opt) => (
					<option key={opt.entityId} value={opt.entityId}>
						{opt.friendlyName} ({opt.state})
					</option>
				))}
			</select>
		</div>
	);
}
