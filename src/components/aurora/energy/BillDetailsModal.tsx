import { type EntityName, useEntity } from "@hakit/core";
import { FileText, Flame, Wallet, Zap } from "lucide-react";
import { useMemo } from "react";
import { type EnergyConfig, parseEnergyKwh } from "../../../lib/energyConfig";
import { ReactECharts } from "../../charts/ECharts";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../../ui/dialog";

const UNSET_ENTITY = "__unset__.sensor" as EntityName;

interface BillDetailsModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	config: EnergyConfig;
}

export function BillDetailsModal({
	open,
	onOpenChange,
	config,
}: BillDetailsModalProps) {
	const gridEnergy = useEntity(config.gridEnergyEntity ?? UNSET_ENTITY, {
		returnNullIfNotFound: true,
	});
	const gasEntity = useEntity(config.gasEntity ?? UNSET_ENTITY, {
		returnNullIfNotFound: true,
	});

	const kwh = config.gridEnergyEntity
		? (parseEnergyKwh(gridEnergy ?? undefined) ?? 0)
		: 0;
	const gasRaw =
		config.gasEntity && gasEntity
			? Number.parseFloat(gasEntity.state)
			: Number.NaN;
	const gasUnits = Number.isFinite(gasRaw) ? gasRaw : 0;

	const elecCost = kwh * config.electricityRate;
	const gasCost = gasUnits * config.gasRate;
	const total = elecCost + gasCost;

	const now = new Date();
	const monthLabel = now.toLocaleDateString(undefined, {
		month: "long",
		year: "numeric",
	});
	const daysInMonth = new Date(
		now.getFullYear(),
		now.getMonth() + 1,
		0,
	).getDate();
	const projectedTotal = total * daysInMonth;
	const budgetRemaining = Math.max(0, config.monthlyBudget - projectedTotal);

	const breakdownData = useMemo(
		() => [
			{
				name: "Electricity",
				value: Number(elecCost.toFixed(2)),
				color: "#3b82f6",
			},
			{ name: "Gas", value: Number(gasCost.toFixed(2)), color: "#f59e0b" },
		],
		[elecCost, gasCost],
	);

	const pieOption = useMemo(
		() => ({
			animation: false,
			tooltip: {
				trigger: "item",
				backgroundColor: "#18181b",
				borderColor: "#27272a",
				borderWidth: 1,
				textStyle: { color: "#ffffff", fontSize: 12 },
				formatter: (params: { name: string; value: number }) =>
					`${params.name}: ${config.currency}${params.value.toFixed(2)}`,
			},
			series: [
				{
					type: "pie",
					radius: ["68%", "92%"],
					padAngle: 4,
					label: { show: false },
					labelLine: { show: false },
					itemStyle: { borderWidth: 0 },
					data: breakdownData.map((entry) => ({
						name: entry.name,
						value: entry.value,
						itemStyle: { color: entry.color },
					})),
				},
			],
		}),
		[breakdownData, config.currency],
	);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				onOpenAutoFocus={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => e.preventDefault()}
				className="z-[60] bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/5 shadow-2xl sm:max-w-[760px] sm:rounded-[32px] p-0 overflow-hidden gap-0"
			>
				<DialogHeader className="sr-only">
					<DialogTitle>Cost Breakdown</DialogTitle>
					<DialogDescription>
						Estimated energy cost breakdown from configured Home Assistant
						tariffs
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col md:flex-row min-h-[480px]">
					{/* Left Sidebar: Live Estimate */}
					<div className="w-full md:w-[300px] bg-white/5 border-b md:border-b-0 md:border-r border-white/5 p-6 flex flex-col relative overflow-hidden">
						<div
							className="absolute top-0 left-0 w-full h-[220px] pointer-events-none"
							style={{
								backgroundImage:
									"radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.16), transparent 70%)",
							}}
						/>
						<div className="relative z-10 flex-1 flex flex-col justify-between">
							<div>
								<div className="flex items-center gap-3 mb-4">
									<div className="p-2 rounded-xl bg-white/5 ring-1 ring-white/10">
										<FileText className="w-5 h-5 text-white/80" />
									</div>
									<span className="text-sm font-medium text-white/60">
										{monthLabel}
									</span>
								</div>
								<p className="text-xs text-zinc-400">Current sensor period</p>
								<h2 className="text-4xl font-light text-white tracking-tight mt-1">
									{config.currency}
									{total.toFixed(2)}
								</h2>
								<p className="text-xs text-zinc-500 mt-3">
									Monthly projection: {config.currency}
									{projectedTotal.toFixed(2)} / {config.currency}
									{config.monthlyBudget.toFixed(2)} budget
								</p>
							</div>

							<div className="p-4 rounded-2xl bg-black/30 border border-white/5 text-xs text-zinc-400">
								No historical utility invoices are imported from Home Assistant.
								Estimates update live from your configured tariffs.
							</div>
						</div>
					</div>

					{/* Right Content: Breakdown */}
					<div className="flex-1 p-4 sm:p-8 flex flex-col justify-between bg-zinc-950/60">
						<div className="flex items-center justify-between mb-4">
							<div>
								<h3 className="text-lg font-medium text-white">
									Tariff Breakdown
								</h3>
								<p className="text-xs text-zinc-500">
									Electricity ({config.currency}
									{config.electricityRate.toFixed(2)}/kWh) & Gas (
									{config.currency}
									{config.gasRate.toFixed(2)}/unit)
								</p>
							</div>
							<div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs text-zinc-300">
								<Wallet className="w-3.5 h-3.5 text-emerald-400" />
								<span>
									{config.currency}
									{budgetRemaining.toFixed(2)} headroom
								</span>
							</div>
						</div>

						<div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center my-auto">
							<div className="h-[220px] w-full">
								<ReactECharts
									option={pieOption}
									style={{ width: "100%", height: "100%" }}
									opts={{ renderer: "canvas" }}
									notMerge
								/>
							</div>

							<div className="space-y-4">
								<div className="p-4 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between">
									<div className="flex items-center gap-3">
										<Zap className="w-4 h-4 text-blue-400" />
										<div>
											<div className="text-sm font-medium text-white">
												Electricity
											</div>
											<div className="text-xs text-zinc-500">
												{kwh.toFixed(2)} kWh
											</div>
										</div>
									</div>
									<span className="text-sm font-semibold text-white">
										{config.currency}
										{elecCost.toFixed(2)}
									</span>
								</div>

								<div className="p-4 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between">
									<div className="flex items-center gap-3">
										<Flame className="w-4 h-4 text-amber-400" />
										<div>
											<div className="text-sm font-medium text-white">Gas</div>
											<div className="text-xs text-zinc-500">
												{gasUnits.toFixed(2)} units
											</div>
										</div>
									</div>
									<span className="text-sm font-semibold text-white">
										{config.currency}
										{gasCost.toFixed(2)}
									</span>
								</div>
							</div>
						</div>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
