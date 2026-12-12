// Single entry point for ECharts: registers only the features the dashboard uses
// so the engine stays tree-shakeable instead of pulling the full `echarts` build.

import { BarChart, LineChart, PieChart } from "echarts/charts";
import {
	GridComponent,
	LegendComponent,
	TitleComponent,
	TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import ReactEChartsCore from "echarts-for-react/lib/core";
import type { EChartsReactProps } from "echarts-for-react/lib/types";
import { forwardRef, useEffect, useState } from "react";
import { usePerformanceMode } from "../../lib/performance-profile";

echarts.use([
	LineChart,
	BarChart,
	PieChart,
	GridComponent,
	TooltipComponent,
	LegendComponent,
	TitleComponent,
	CanvasRenderer,
]);

export type AuroraEChartsProps = Omit<EChartsReactProps, "echarts">;

/** Long enough to clear the 140ms popup transition, plus one frame. */
const DEFERRED_MOUNT_MS = 150;

export const ReactECharts = forwardRef<ReactEChartsCore, AuroraEChartsProps>(
	function ReactECharts(props, ref) {
		const { enabled } = usePerformanceMode();
		const [mounted, setMounted] = useState(!enabled);

		// Charts live inside popups: initialising the canvas in the same frame as
		// the panel's enter animation spends the frame budget twice. Wait for the
		// transition to land, then mount on the next frame.
		useEffect(() => {
			if (!enabled) {
				setMounted(true);
				return;
			}
			let frame = 0;
			const timer = setTimeout(() => {
				frame = requestAnimationFrame(() => setMounted(true));
			}, DEFERRED_MOUNT_MS);
			return () => {
				clearTimeout(timer);
				cancelAnimationFrame(frame);
			};
		}, [enabled]);

		// Keep the layout box so the panel does not shift when the chart lands.
		if (!mounted) return <div style={props.style} />;

		const option = props.option
			? {
					animation: false,
					...props.option,
					...(enabled ? { animation: false } : {}),
				}
			: props.option;

		return (
			<ReactEChartsCore
				ref={ref}
				echarts={echarts}
				{...props}
				opts={{ renderer: "canvas", ...props.opts }}
				option={option}
			/>
		);
	},
);
