import { type EntityName, useHistory } from "@hakit/core";
import { useMemo, useState } from "react";
import type { EnergyConfig } from "../../../lib/energyConfig";
import { extractNumericHistoryPoints } from "../../../lib/historyUtils";
import { cn } from "../../../lib/utils";
import { ReactECharts } from "../../charts/ECharts";

const UNSET_ENTITY = "__unset__.sensor" as EntityName;

export function EnergyTrendChart({ config }: { config: EnergyConfig }) {
	const [period, setPeriod] = useState<"12h" | "24h" | "7d" | "30d">("24h");
	const hoursToShow =
		period === "12h" ? 12 : period === "24h" ? 24 : period === "7d" ? 168 : 720;

	const gridHistory = useHistory(config.gridPowerEntity ?? UNSET_ENTITY, {
		hoursToShow,
		disable: !config.gridPowerEntity,
	});
	const gasHistory = useHistory(config.gasEntity ?? UNSET_ENTITY, {
		hoursToShow,
		disable: !config.gasEntity,
	});

	const gridPoints = useMemo(
		() =>
			extractNumericHistoryPoints(
				gridHistory.entityHistory,
				gridHistory.timeline,
			),
		[gridHistory.entityHistory, gridHistory.timeline],
	);
	const gasPoints = useMemo(
		() =>
			extractNumericHistoryPoints(
				gasHistory.entityHistory,
				gasHistory.timeline,
			),
		[gasHistory.entityHistory, gasHistory.timeline],
	);

	const hasData = gridPoints.length > 0 || gasPoints.length > 0;
	const labels = (
		gridPoints.length >= gasPoints.length ? gridPoints : gasPoints
	).map((pt) => pt.time ?? "");

	const option = useMemo(
		() => ({
			animation: false,
			grid: { top: 20, right: 44, bottom: 28, left: 48 },
			tooltip: {
				trigger: "axis",
				axisPointer: {
					type: "shadow",
					shadowStyle: { color: "rgba(255, 255, 255, 0.05)" },
				},
				backgroundColor: "rgba(24, 24, 27, 0.94)",
				borderColor: "rgba(255, 255, 255, 0.12)",
				borderWidth: 1,
				textStyle: { color: "#f4f4f5", fontSize: 12 },
			},
			xAxis: {
				type: "category",
				data: labels,
				axisLine: { show: false },
				axisTick: { show: false },
				axisLabel: { color: "#71717a", fontSize: 10, margin: 10 },
			},
			yAxis: [
				{
					type: "value",
					position: "left",
					axisLine: { show: false },
					axisTick: { show: false },
					splitLine: {
						lineStyle: { color: "rgba(255, 255, 255, 0.05)", type: "dashed" },
					},
					axisLabel: {
						color: "#71717a",
						fontSize: 10,
						formatter: "{value}",
					},
				},
			],
			series: [
				{
					name: "Grid Power",
					type: "line",
					smooth: true,
					showSymbol: false,
					data: gridPoints.map((d) => d.value),
					lineStyle: { color: "#3b82f6", width: 2 },
					itemStyle: { color: "#3b82f6" },
				},
				{
					name: "Gas",
					type: "line",
					smooth: true,
					showSymbol: false,
					data: gasPoints.map((d) => d.value),
					lineStyle: { color: "#f59e0b", width: 2 },
					itemStyle: { color: "#f59e0b" },
				},
			],
		}),
		[labels, gridPoints, gasPoints],
	);

	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col">
			<div className="flex justify-between items-center mb-6">
				<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider">
					Trend Master
				</h3>
				<div className="flex bg-white/5 rounded-lg p-1 gap-1">
					{(["12h", "24h", "7d", "30d"] as const).map((p) => (
						<button
							type="button"
							key={p}
							onClick={() => setPeriod(p)}
							className={cn(
								"px-3 py-1 text-xs font-medium rounded-md transition-colors",
								period === p
									? "bg-white/10 text-white shadow-sm"
									: "text-zinc-500 hover:text-zinc-300",
							)}
						>
							{p}
						</button>
					))}
				</div>
			</div>

			<div className="flex-1 min-h-0">
				{!config.gridPowerEntity && !config.gasEntity ? (
					<div className="h-full flex items-center justify-center text-xs text-zinc-500">
						Configure Grid or Gas sensors to view trend history.
					</div>
				) : gridHistory.loading && !hasData ? (
					<div className="h-full flex items-center justify-center text-xs text-zinc-500">
						Loading Recorder history...
					</div>
				) : !hasData ? (
					<div className="h-full flex items-center justify-center text-xs text-zinc-500">
						No recorded samples in the last {period}.
					</div>
				) : (
					<ReactECharts
						option={option}
						style={{ width: "100%", height: "100%" }}
						opts={{ renderer: "canvas" }}
						notMerge
					/>
				)}
			</div>
		</div>
	);
}
