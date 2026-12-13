import { type EntityName, useEntity } from "@hakit/core";
import { Flame, Gauge, TrendingUp, Wallet } from "lucide-react";
import type React from "react";
import {
	type EnergyConfig,
	parseEnergyKwh,
	parsePowerWatts,
} from "../../../lib/energyConfig";
import { cn } from "../../../lib/utils";

const UNSET_ENTITY = "__unset__.sensor" as EntityName;

const KPICard = ({
	className,
	title,
	children,
	onClick,
}: {
	className?: string;
	title: string;
	children: React.ReactNode;
	onClick?: () => void;
}) => {
	return (
		<div
			onClick={onClick}
			className={cn(
				"relative min-w-0 p-4 sm:p-5 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex flex-col gap-3 overflow-hidden",
				onClick &&
					"cursor-pointer hover:bg-white/5 hover:border-white/20 transition-colors active:scale-[0.98]",
				className,
			)}
		>
			<div className="flex items-center gap-2 mb-1">
				<h3 className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
					{title}
				</h3>
			</div>
			<div className="flex-1 flex flex-col justify-end">{children}</div>
		</div>
	);
};

export function EnergyKPICards({
	config,
	onBillClick,
}: {
	config: EnergyConfig;
	onBillClick?: () => void;
}) {
	const gridPower = useEntity(config.gridPowerEntity ?? UNSET_ENTITY, {
		returnNullIfNotFound: true,
	});
	const gridEnergy = useEntity(config.gridEnergyEntity ?? UNSET_ENTITY, {
		returnNullIfNotFound: true,
	});
	const solarPower = useEntity(config.solarPowerEntity ?? UNSET_ENTITY, {
		returnNullIfNotFound: true,
	});
	const gasEntity = useEntity(config.gasEntity ?? UNSET_ENTITY, {
		returnNullIfNotFound: true,
	});

	const gridWatts = config.gridPowerEntity
		? parsePowerWatts(gridPower ?? undefined)
		: null;
	const solarWatts = config.solarPowerEntity
		? parsePowerWatts(solarPower ?? undefined)
		: null;
	const totalWatts =
		gridWatts !== null || solarWatts !== null
			? (gridWatts ?? 0) + (solarWatts ?? 0)
			: null;

	const energyKwh = config.gridEnergyEntity
		? parseEnergyKwh(gridEnergy ?? undefined)
		: null;
	const gasReading =
		config.gasEntity && gasEntity
			? Number.parseFloat(gasEntity.state)
			: Number.NaN;
	const gasValue = Number.isFinite(gasReading) ? gasReading : null;
	const gasUnit = String(gasEntity?.attributes?.unit_of_measurement ?? "m³");

	const dailyElecCost =
		energyKwh !== null ? energyKwh * config.electricityRate : 0;
	const dailyGasCost = gasValue !== null ? gasValue * config.gasRate : 0;
	const hasCostData = energyKwh !== null || gasValue !== null;
	const todayCost = dailyElecCost + dailyGasCost;
	const hourlyRate =
		gridWatts !== null ? (gridWatts / 1000) * config.electricityRate : null;

	const now = new Date();
	const daysInMonth = new Date(
		now.getFullYear(),
		now.getMonth() + 1,
		0,
	).getDate();
	const projectedMonthly = hasCostData ? todayCost * daysInMonth : null;
	const budgetPct =
		projectedMonthly !== null && config.monthlyBudget > 0
			? Math.min(
					100,
					Math.round((projectedMonthly / config.monthlyBudget) * 100),
				)
			: 0;
	const gaugeDash =
		totalWatts !== null
			? Math.min(100, Math.max(0, Math.round(totalWatts / 50)))
			: 0;

	return (
		<div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6 w-full auto-rows-[minmax(130px,auto)] lg:h-40">
			{/* 1. Real-Time Power Gauge */}
			<KPICard title="Real-Time Power">
				<div className="flex items-end justify-between">
					<div>
						<div className="flex items-baseline gap-1">
							<span className="text-4xl font-light text-white tracking-tighter">
								{totalWatts !== null ? Math.round(totalWatts) : "--"}
							</span>
							<span className="text-sm font-medium text-zinc-500">W</span>
						</div>
						<div className="text-[10px] text-zinc-500 mt-1 flex gap-2">
							<span>
								Grid: {gridWatts !== null ? `${Math.round(gridWatts)}W` : "--"}
							</span>
							<span className="text-green-500/70">
								Solar:{" "}
								{solarWatts !== null ? `${Math.round(solarWatts)}W` : "--"}
							</span>
						</div>
					</div>
					<div className="relative w-16 h-16 flex items-center justify-center">
						<svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
							<path
								className="text-white/10"
								d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
								fill="none"
								stroke="currentColor"
								strokeWidth="4"
							/>
							<path
								className="text-amber-500 drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]"
								strokeDasharray={`${gaugeDash}, 100`}
								d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
								fill="none"
								stroke="currentColor"
								strokeWidth="4"
							/>
						</svg>
						<Gauge className="w-5 h-5 text-amber-500 absolute" />
					</div>
				</div>
			</KPICard>

			{/* 2. Today's Cost Ticker */}
			<KPICard title="Estimated Cost">
				<div className="flex items-end justify-between">
					<div>
						<div className="flex items-baseline gap-1">
							<span className="text-4xl font-light text-white tracking-tighter">
								{config.currency}
								{todayCost.toFixed(2)}
							</span>
						</div>
						<div className="flex items-center gap-1.5 mt-2 px-2 py-1 rounded-full bg-red-500/10 border border-red-500/20 w-fit">
							<Flame className="w-3 h-3 text-red-500 fill-red-500" />
							<span className="text-[10px] text-red-300 font-medium">
								{hourlyRate !== null
									? `${config.currency}${hourlyRate.toFixed(2)} / hour`
									: `${config.currency}0.00 / hour`}
							</span>
						</div>
					</div>
					<div className="p-3 rounded-full bg-white/5 ring-1 ring-white/5">
						<Wallet className="w-5 h-5 text-white/40" />
					</div>
				</div>
			</KPICard>

			{/* 3. Gas Tracker */}
			<KPICard title="Gas Usage">
				<div className="flex flex-col gap-1">
					<div className="flex items-baseline gap-1">
						<span className="text-4xl font-light text-white tracking-tighter">
							{gasValue !== null ? gasValue.toFixed(1) : "--"}
						</span>
						<span className="text-sm font-medium text-zinc-500">{gasUnit}</span>
					</div>
					<div className="flex justify-between items-end mt-1">
						<span className="text-xs text-zinc-500">
							{gasValue !== null
								? `${config.currency}${dailyGasCost.toFixed(2)} est.`
								: "Not configured"}
						</span>
						<div className="flex items-center gap-1 text-xs text-zinc-400">
							<TrendingUp className="w-3 h-3" />
							<span>
								Tariff {config.currency}
								{config.gasRate.toFixed(2)}
							</span>
						</div>
					</div>
				</div>
			</KPICard>

			{/* 4. Bill Projector */}
			<KPICard title="Projected Bill" onClick={onBillClick}>
				<div className="flex flex-col gap-3">
					<div className="flex justify-between items-end">
						<div className="flex flex-col">
							<span className="text-sm text-zinc-400">Monthly est.</span>
							<span className="text-2xl font-light text-white">
								{projectedMonthly !== null
									? `${config.currency}${projectedMonthly.toFixed(0)}`
									: `${config.currency}0`}
							</span>
						</div>
						<div className="text-right">
							<span className="text-xs text-zinc-500">Budget</span>
							<div className="text-sm text-white/80">
								{config.currency}
								{config.monthlyBudget.toFixed(2)}
							</div>
						</div>
					</div>
					<div className="relative h-2 w-full bg-white/5 rounded-full overflow-hidden">
						<div
							className="absolute top-0 left-0 h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full"
							style={{ width: `${budgetPct}%` }}
						/>
					</div>
					<div className="flex justify-between text-[10px] text-zinc-500 uppercase">
						<span>{budgetPct}% of budget</span>
						<span>Details</span>
					</div>
				</div>
			</KPICard>
		</div>
	);
}
