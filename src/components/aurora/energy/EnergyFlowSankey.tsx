import { useStore } from "@hakit/core";
import { useMemo, useState } from "react";
import { type EnergyConfig, parsePowerWatts } from "../../../lib/energyConfig";
import { cn } from "../../../lib/utils";

export function EnergyFlowSankey({ config }: { config: EnergyConfig }) {
	const [hoveredPath, setHoveredPath] = useState<string | null>(null);

	const trackedIds = useMemo(
		() =>
			[
				config.gridPowerEntity,
				config.solarPowerEntity,
				...config.deviceEntities,
			].filter(Boolean) as string[],
		[config.gridPowerEntity, config.solarPowerEntity, config.deviceEntities],
	);

	const signature = useStore((state) => {
		const entities = state.entities;
		if (!entities || trackedIds.length === 0) return "";
		return trackedIds
			.map((id) => `${id}:${String(entities[id]?.state ?? "")}`)
			.join("|");
	});

	const { sources, devices, flows } = useMemo(() => {
		void signature;
		const entities = useStore.getState().entities ?? {};
		const gridW = config.gridPowerEntity
			? (parsePowerWatts(entities[config.gridPowerEntity]) ?? 0)
			: 0;
		const solarW = config.solarPowerEntity
			? (parsePowerWatts(entities[config.solarPowerEntity]) ?? 0)
			: 0;

		const nextSources = [
			...(config.gridPowerEntity
				? [
						{
							id: "grid",
							label: "Grid",
							value: Math.max(0, gridW),
							color: "#3b82f6",
						},
					]
				: []),
			...(config.solarPowerEntity
				? [
						{
							id: "solar",
							label: "Solar",
							value: Math.max(0, solarW),
							color: "#22c55e",
						},
					]
				: []),
		];

		const nextDevices = config.deviceEntities.slice(0, 5).map((id) => {
			const ent = entities[id];
			const watts = Math.max(0, parsePowerWatts(ent) ?? 0);
			const label = String(
				ent?.attributes?.friendly_name || id.split(".")[1] || id,
			);
			return { id, label, value: watts };
		});

		const primarySource = nextSources[0];
		const nextFlows =
			primarySource && nextDevices.length > 0
				? nextDevices.map((dev) => ({
						from: primarySource.id,
						to: dev.id,
						value: dev.value,
					}))
				: [];

		return { sources: nextSources, devices: nextDevices, flows: nextFlows };
	}, [
		config.gridPowerEntity,
		config.solarPowerEntity,
		config.deviceEntities,
		signature,
	]);

	const width = 800;
	const height = 400;
	const colWidth = 170;

	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col">
			<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-6">
				Energy Flow
			</h3>

			{sources.length === 0 ? (
				<div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
					Configure Grid or Solar power sensors to view energy flow.
				</div>
			) : (
				<div className="flex-1 relative flex items-center justify-center min-h-[300px]">
					<svg
						viewBox={`0 0 ${width} ${height}`}
						className="w-full h-full overflow-visible"
					>
						{flows.map((flow) => {
							const sourceIdx = sources.findIndex((s) => s.id === flow.from);
							const devIdx = devices.findIndex((d) => d.id === flow.to);
							const startY = 80 + sourceIdx * 150 + 30;
							const endY = 45 + devIdx * 65 + 22;
							const startX = colWidth;
							const endX = width - colWidth;
							const pathId = `${flow.from}-${flow.to}`;
							const isHovered = hoveredPath === pathId;

							return (
								<path
									key={pathId}
									d={`M ${startX} ${startY} C ${startX + 180} ${startY}, ${endX - 180} ${endY}, ${endX} ${endY}`}
									fill="none"
									stroke={flow.from === "grid" ? "#3b82f6" : "#22c55e"}
									strokeWidth={Math.max(4, Math.min(28, flow.value / 40))}
									strokeOpacity={isHovered ? 0.8 : 0.25}
									onMouseEnter={() => setHoveredPath(pathId)}
									onMouseLeave={() => setHoveredPath(null)}
									className="transition-opacity duration-150 cursor-pointer"
								/>
							);
						})}

						{sources.map((src, i) => (
							<g key={src.id} transform={`translate(0, ${80 + i * 150})`}>
								<rect
									width={colWidth}
									height={60}
									rx={16}
									fill="#18181b"
									stroke={src.color}
									strokeWidth={2}
									strokeOpacity={0.5}
								/>
								<text x={20} y={28} fill="#fff" fontSize={14} fontWeight="bold">
									{src.label}
								</text>
								<text x={20} y={46} fill="#a1a1aa" fontSize={12}>
									{Math.round(src.value)} W
								</text>
							</g>
						))}

						{devices.map((dev, i) => (
							<g
								key={dev.id}
								transform={`translate(${width - colWidth}, ${45 + i * 65})`}
							>
								<rect
									width={colWidth}
									height={44}
									rx={12}
									fill="#27272a"
									className={cn(
										"transition-opacity duration-150",
										hoveredPath?.endsWith(dev.id)
											? "opacity-100"
											: "opacity-80",
									)}
								/>
								<text
									x={16}
									y={20}
									fill="#e4e4e7"
									fontSize={12}
									fontWeight="500"
								>
									{dev.label.slice(0, 18)}
								</text>
								<text x={16} y={35} fill="#a1a1aa" fontSize={11}>
									{Math.round(dev.value)} W
								</text>
							</g>
						))}
					</svg>
				</div>
			)}
		</div>
	);
}
