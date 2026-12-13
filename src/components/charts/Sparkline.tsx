import { useMemo } from "react";
import { ReactECharts } from "./ECharts";

export interface SparklinePoint {
	t: number | string;
	v: number;
}

export interface SparklineProps {
	data: SparklinePoint[];
	height?: number;
	color?: string;
	gradientFrom?: string;
	gradientTo?: string;
	smooth?: boolean;
	showTooltip?: boolean;
	className?: string;
	ariaLabel?: string;
}

export function Sparkline({
	data,
	height = 42,
	color = "#25A6FF",
	gradientFrom = "rgba(37,166,255,0.35)",
	gradientTo = "rgba(37,166,255,0.05)",
	smooth = true,
	showTooltip = true,
	className,
	ariaLabel = "trend sparkline",
}: SparklineProps) {
	const option = useMemo(
		() => ({
			animation: false,
			backgroundColor: "transparent",
			grid: { left: 0, right: 0, top: 0, bottom: 0 },
			tooltip: showTooltip
				? {
						trigger: "axis" as const,
						backgroundColor: "rgba(0,0,0,0.75)",
						borderColor: color,
						borderWidth: 1,
						padding: 6,
						textStyle: { color: "#fff", fontSize: 11 },
						axisPointer: {
							type: "line" as const,
							lineStyle: { color, width: 1 },
						},
					}
				: undefined,
			xAxis: {
				type: "category" as const,
				show: false,
				boundaryGap: false,
				data: data.map((p) => p.t),
			},
			yAxis: {
				type: "value" as const,
				show: false,
				scale: true,
			},
			series: [
				{
					type: "line" as const,
					data: data.map((p) => p.v),
					smooth,
					symbol: "none",
					lineStyle: { color, width: 1.6 },
					areaStyle: {
						color: {
							type: "linear" as const,
							x: 0,
							y: 0,
							x2: 0,
							y2: 1,
							colorStops: [
								{ offset: 0, color: gradientFrom },
								{ offset: 1, color: gradientTo },
							],
						},
					},
					sampling: "lttb" as const,
				},
			],
		}),
		[data, color, gradientFrom, gradientTo, smooth, showTooltip],
	);

	return (
		<div
			className={className}
			style={{ height }}
			role="img"
			aria-label={ariaLabel}
		>
			<ReactECharts
				option={option}
				style={{ height: "100%", width: "100%" }}
				opts={{ renderer: "canvas" }}
				notMerge
			/>
		</div>
	);
}
