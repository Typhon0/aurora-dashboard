import * as echarts from "echarts/core";
import { useMemo } from "react";
import { ReactECharts } from "./ECharts";

export interface AreaPoint {
	time?: string | number;
	value: number;
}

interface CanvasAreaChartProps {
	data: AreaPoint[];
	color: string;
	strokeWidth?: number;
	step?: boolean;
	showTooltip?: boolean;
	showGrid?: boolean;
	areaOpacity?: number;
	deferMount?: boolean;
}

/**
 * Lightweight Canvas-backed area/sparkline chart for RK3566 / Mali-G52.
 * Replaces Recharts SVG AreaChart with zero animation and zero DOM overhead.
 */
export function CanvasAreaChart({
	data,
	color,
	strokeWidth = 2,
	step = false,
	showTooltip = false,
	showGrid = false,
	areaOpacity = 0.4,
}: CanvasAreaChartProps) {
	const option = useMemo(
		() => ({
			animation: false,
			grid: {
				top: showGrid ? 10 : 2,
				right: 0,
				bottom: 0,
				left: 0,
			},
			tooltip: showTooltip
				? {
						trigger: "axis",
						backgroundColor: "rgba(24, 24, 27, 0.94)",
						borderColor: "rgba(255, 255, 255, 0.12)",
						borderWidth: 1,
						textStyle: { color, fontSize: 12 },
						axisPointer: {
							lineStyle: { color: "rgba(255, 255, 255, 0.18)", width: 1 },
						},
					}
				: { show: false },
			xAxis: {
				type: "category",
				show: false,
				boundaryGap: false,
				data: data.map((d, i) => d.time ?? i),
			},
			yAxis: {
				type: "value",
				show: false,
				splitLine: {
					show: showGrid,
					lineStyle: { color: "rgba(255, 255, 255, 0.05)", type: "dashed" },
				},
			},
			series: [
				{
					type: "line",
					data: data.map((d) => d.value),
					smooth: !step,
					step: step ? "middle" : false,
					showSymbol: false,
					lineStyle: { color, width: strokeWidth },
					itemStyle: { color },
					areaStyle: {
						color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
							{ offset: 0, color },
							{ offset: 1, color: "rgba(0, 0, 0, 0)" },
						]),
						opacity: areaOpacity,
					},
				},
			],
		}),
		[data, color, strokeWidth, step, showTooltip, showGrid, areaOpacity],
	);

	return (
		<ReactECharts
			option={option}
			style={{ width: "100%", height: "100%" }}
			opts={{ renderer: "canvas" }}
			notMerge
		/>
	);
}
