import { useState } from "react";
import { cn } from "../../../lib/utils";

// Mock Data
const sources = [
	{ id: "grid", label: "Grid", value: 450, color: "#3b82f6" }, // Blue
	{ id: "gas", label: "Gas", value: 800, color: "#f59e0b" }, // Amber
];

const categories = [
	{ id: "hvac", label: "HVAC", value: 600 },
	{ id: "kitchen", label: "Kitchen", value: 350 },
	{ id: "lights", label: "Lights", value: 150 },
	{ id: "media", label: "Media", value: 150 },
];

const devices = [
	{ id: "furnace", label: "Furnace", value: 600, parent: "hvac" },
	{ id: "oven", label: "Oven", value: 200, parent: "kitchen" },
	{ id: "fridge", label: "Fridge", value: 150, parent: "kitchen" },
	{ id: "spots", label: "Spots", value: 100, parent: "lights" },
	{ id: "tv", label: "TV", value: 150, parent: "media" },
];

const flows = [
	// Grid Flows
	{ from: "grid", to: "kitchen", value: 200 },
	{ from: "grid", to: "lights", value: 150 },
	{ from: "grid", to: "media", value: 100 },
	// Gas Flows
	{ from: "gas", to: "hvac", value: 600 },
	{ from: "gas", to: "kitchen", value: 200 },
];

// Helper to calculate Y positions roughly
// This is a simplified Sankey renderer for visual purposes
export function EnergyFlowSankey() {
	const [hoveredPath, setHoveredPath] = useState<string | null>(null);

	// SVG dimensions
	const width = 800;
	const height = 400;
	const colWidth = 150;

	// Calculate vertical positions
	const getSourceY = (index: number) => 50 + index * 150;
	const getCatY = (index: number) => 50 + index * 80;
	const getDevY = (index: number) => 50 + index * 60;

	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col">
			<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-6">
				Energy Flow
			</h3>

			<div className="flex-1 relative overflow-hidden">
				<svg
					width="100%"
					height="100%"
					viewBox={`0 0 ${width} ${height}`}
					className="overflow-visible"
				>
					<defs>
						<linearGradient id="grad-grid" x1="0" y1="0" x2="1" y2="0">
							<stop offset="0%" stopColor="#3b82f6" stopOpacity="0.5" />
							<stop offset="100%" stopColor="#3b82f6" stopOpacity="0.1" />
						</linearGradient>
						<linearGradient id="grad-gas" x1="0" y1="0" x2="1" y2="0">
							<stop offset="0%" stopColor="#f59e0b" stopOpacity="0.5" />
							<stop offset="100%" stopColor="#f59e0b" stopOpacity="0.1" />
						</linearGradient>
					</defs>

					{/* Links: Source -> Category */}
					{flows.map((flow) => {
						const sourceIndex = sources.findIndex((s) => s.id === flow.from);
						const catIndex = categories.findIndex((c) => c.id === flow.to);

						const x1 = colWidth;
						const y1 = getSourceY(sourceIndex) + 20; // center of node
						const x2 = width / 2 - colWidth / 2;
						const y2 = getCatY(catIndex) + 20;

						// Cubic bezier
						const path = `M ${x1} ${y1} C ${x1 + 100} ${y1}, ${x2 - 100} ${y2}, ${x2} ${y2}`;
						const isHovered = hoveredPath === `${flow.from}-${flow.to}`;
						const isDimmed = hoveredPath && !isHovered;

						return (
							<path
								key={`${flow.from}-${flow.to}`}
								d={path}
								stroke={`url(#grad-${flow.from})`}
								strokeWidth={Math.max(2, flow.value / 10)}
								fill="none"
								className={cn(
									"transition-opacity duration-150 cursor-pointer",
									isHovered ? "opacity-100 stroke-2" : "opacity-40",
									isDimmed && "opacity-10",
								)}
								onMouseEnter={() => setHoveredPath(`${flow.from}-${flow.to}`)}
								onMouseLeave={() => setHoveredPath(null)}
							/>
						);
					})}

					{/* Links: Category -> Device (Simplified generic lines for visual) */}
					{devices.map((dev, i) => {
						const catIndex = categories.findIndex((c) => c.id === dev.parent);
						if (catIndex === -1) return null;

						const x1 = width / 2 + colWidth / 2;
						const y1 = getCatY(catIndex) + 20;
						const x2 = width - colWidth;
						const y2 = getDevY(i) + 15;

						const path = `M ${x1} ${y1} C ${x1 + 50} ${y1}, ${x2 - 50} ${y2}, ${x2} ${y2}`;

						return (
							<path
								key={`dev-${dev.id}`}
								d={path}
								stroke="rgba(255,255,255,0.1)"
								strokeWidth={2}
								fill="none"
							/>
						);
					})}

					{/* Nodes: Source */}
					{sources.map((s, i) => (
						<g key={s.id} transform={`translate(0, ${getSourceY(i)})`}>
							<rect
								width={colWidth}
								height={40}
								rx={12}
								fill={s.color}
								fillOpacity="0.2"
								stroke={s.color}
								strokeOpacity="0.5"
							/>
							<text x={20} y={25} fill="white" fontSize="14" fontWeight="500">
								{s.label}
							</text>
							<text
								x={120}
								y={25}
								fill="white"
								fontSize="12"
								textAnchor="end"
								opacity="0.7"
							>
								{s.value}W
							</text>
						</g>
					))}

					{/* Nodes: Category */}
					{categories.map((c, i) => (
						<g
							key={c.id}
							transform={`translate(${width / 2 - colWidth / 2}, ${getCatY(i)})`}
						>
							<rect
								width={colWidth}
								height={40}
								rx={12}
								fill="rgba(255,255,255,0.05)"
								stroke="rgba(255,255,255,0.1)"
							/>
							<text x={20} y={25} fill="white" fontSize="14" fontWeight="500">
								{c.label}
							</text>
							<text
								x={120}
								y={25}
								fill="white"
								fontSize="12"
								textAnchor="end"
								opacity="0.7"
							>
								{c.value}W
							</text>
						</g>
					))}

					{/* Nodes: Devices */}
					{devices.map((d, i) => (
						<g
							key={d.id}
							transform={`translate(${width - colWidth}, ${getDevY(i)})`}
						>
							<rect
								width={colWidth}
								height={30}
								rx={8}
								fill="rgba(255,255,255,0.02)"
								stroke="rgba(255,255,255,0.05)"
							/>
							<text x={15} y={20} fill="white" fontSize="12">
								{d.label}
							</text>
							<text
								x={130}
								y={20}
								fill="white"
								fontSize="10"
								textAnchor="end"
								opacity="0.6"
							>
								{d.value}W
							</text>
						</g>
					))}
				</svg>
			</div>
		</div>
	);
}
