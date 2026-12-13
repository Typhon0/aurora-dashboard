import { type EntityName, useEntity } from "@hakit/core";
import { type EnergyConfig, parsePowerWatts } from "../../../lib/energyConfig";
import { cn } from "../../../lib/utils";
import { EntityLogbookList } from "../base/EntityLogbookList";

function DeviceRow({
	entityId,
	electricityRate,
	currency,
}: {
	entityId: EntityName;
	electricityRate: number;
	currency: string;
}) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const watts = parsePowerWatts(entity ?? undefined);
	const name =
		(entity?.attributes?.friendly_name as string | undefined) || entityId;
	const state = String(entity?.state ?? "unavailable");
	const isActive = watts !== null ? watts > 5 : state === "on";
	const estHourlyCost =
		watts !== null ? (watts / 1000) * electricityRate : null;

	return (
		<tr className="group hover:bg-white/5 transition-colors">
			<td className="py-3 pl-2">
				<span className="text-sm text-white/90 font-medium">{name}</span>
			</td>
			<td className="py-3">
				<div
					className={cn(
						"inline-flex items-center px-2 py-0.5 rounded-full text-[10px] border capitalize",
						isActive
							? "bg-green-500/10 text-green-400 border-green-500/20"
							: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20",
					)}
				>
					{entity ? state : "missing"}
				</div>
			</td>
			<td className="py-3 text-right text-sm text-white/80 tabular-nums">
				{watts !== null ? `${Math.round(watts)} W` : "--"}
			</td>
			<td className="py-3 pr-2 text-right text-sm text-white tabular-nums font-medium">
				{estHourlyCost !== null
					? `${currency}${estHourlyCost.toFixed(3)}/h`
					: "--"}
			</td>
		</tr>
	);
}

export function DeviceLeaderboard({ config }: { config: EnergyConfig }) {
	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col overflow-hidden">
			<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">
				Device Leaderboard
			</h3>

			{config.deviceEntities.length === 0 ? (
				<div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
					No monitored device sensors configured.
				</div>
			) : (
				<div className="overflow-auto -mx-2 px-2 [contain:content] will-change-[scroll-position]">
					<table className="w-full text-left border-collapse">
						<thead>
							<tr className="text-xs text-zinc-500 border-b border-white/5">
								<th className="py-2 pl-2 font-medium">Device Name</th>
								<th className="py-2 font-medium">State</th>
								<th className="py-2 font-medium text-right">Current</th>
								<th className="py-2 pr-2 font-medium text-right">Est. Rate</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-white/5">
							{config.deviceEntities.map((id) => (
								<DeviceRow
									key={id}
									entityId={id}
									electricityRate={config.electricityRate}
									currency={config.currency}
								/>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}

export function InsightLog({ config }: { config: EnergyConfig }) {
	const primaryEntityId =
		config.gridPowerEntity ??
		config.gridEnergyEntity ??
		config.solarPowerEntity ??
		config.gasEntity ??
		config.deviceEntities[0];

	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col overflow-hidden">
			<div className="flex items-center justify-between mb-4">
				<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider">
					Energy Logbook
				</h3>
				<span className="px-2 py-0.5 rounded text-[10px] bg-blue-500/10 text-blue-400 border border-blue-500/20">
					Home Assistant
				</span>
			</div>

			{primaryEntityId ? (
				<EntityLogbookList
					entityId={primaryEntityId}
					hoursToShow={24}
					maxItems={15}
					className="flex-1 pr-1"
				/>
			) : (
				<div className="flex-1 flex items-center justify-center text-xs text-zinc-500 text-center">
					Configure an energy sensor to view Home Assistant logbook events.
				</div>
			)}
		</div>
	);
}
