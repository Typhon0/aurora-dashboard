import { useMemo, useState } from "react";
import { cn } from "../../../lib/utils";
import { ReactECharts } from "../../charts/ECharts";

const data = Array.from({ length: 24 }, (_, i) => ({
	hour: `${i}:00`,
	elec: Math.floor(Math.random() * 500) + 100,
	gas: Math.floor(Math.random() * 300) + 50,
	cost: Number((Math.random() * 0.5).toFixed(2)),
	temp: 20 + Math.sin(i / 4) * 5,
}));

export function EnergyTrendChart() {
	const [period, setPeriod] = useState<"12h" | "24h" | "7d" | "30d">("24h");

	const periodScale =
		period === "12h"
			? 0.85
			: period === "7d"
				? 1.1
				: period === "30d"
					? 1.25
					: 1;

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
				data: data.map((d) => d.hour),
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
						formatter: "{value}W",
					},
				},
				{
					type: "value",
					position: "right",
					axisLine: { show: false },
					axisTick: { show: false },
					splitLine: { show: false },
					axisLabel: {
						color: "#f59e0b",
						fontSize: 10,
						formatter: (v: number) => `€${v.toFixed(2)}`,
					},
				},
			],
			series: [
				{
					name: "Electricity",
					type: "bar",
					stack: "energy",
					yAxisIndex: 0,
					data: data.map((d) => Math.round(d.elec * periodScale)),
					itemStyle: {
						color: "rgba(59, 130, 246, 0.72)",
						borderRadius: [0, 0, 4, 4],
					},
					emphasis: {
						itemStyle: {
							color: "#3b82f6",
							borderColor: "#60a5fa",
							borderWidth: 1,
						},
					},
				},
				{
					name: "Gas",
					type: "bar",
					stack: "energy",
					yAxisIndex: 0,
					data: data.map((d) => Math.round(d.gas * periodScale)),
					itemStyle: {
						color: "rgba(245, 158, 11, 0.72)",
						borderRadius: [4, 4, 0, 0],
					},
					emphasis: {
						itemStyle: {
							color: "#f59e0b",
							borderColor: "#fbbf24",
							borderWidth: 1,
						},
					},
				},
				{
					name: "Cost",
					type: "line",
					yAxisIndex: 1,
					smooth: true,
					showSymbol: false,
					symbolSize: 6,
					data: data.map((d) => d.cost),
					lineStyle: { color: "#ef4444", width: 2 },
					itemStyle: { color: "#ef4444" },
				},
			],
		}),
		[periodScale],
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
				<ReactECharts
					option={option}
					style={{ width: "100%", height: "100%" }}
					opts={{ renderer: "canvas" }}
					notMerge
				/>
			</div>
		</div>
	);
}
