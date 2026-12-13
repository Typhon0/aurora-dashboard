import { Settings2, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import {
	type EnergyConfig,
	isEnergyConfigured,
	loadEnergyConfig,
	saveEnergyConfig,
} from "../../lib/energyConfig";
import { BillDetailsModal } from "./energy/BillDetailsModal";
import { DeviceLeaderboard, InsightLog } from "./energy/DeviceLeaderboard";
import { EnergyDataConfigModal } from "./energy/EnergyDataConfigModal";
import { EnergyFlowSankey } from "./energy/EnergyFlowSankey";
import { EnergyKPICards } from "./energy/EnergyKPICards";
import { EnergyTrendChart } from "./energy/EnergyTrendChart";

interface AuroraEnergyViewProps {
	onClose: () => void;
}

const DEFERRED_CHARTS_MS = 150;

function ChartPanelSkeleton({ title }: { title: string }) {
	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/90 border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex flex-col">
			<div className="h-4 w-32 rounded bg-white/10 mb-6" aria-label={title} />
			<div className="flex-1 rounded-2xl bg-white/[0.03] border border-white/5" />
		</div>
	);
}

export function AuroraEnergyView({ onClose }: AuroraEnergyViewProps) {
	const [config, setConfig] = useState<EnergyConfig>(() =>
		loadEnergyConfig(localStorage),
	);
	const [showBillModal, setShowBillModal] = useState(false);
	const [showConfigModal, setShowConfigModal] = useState(false);
	const [chartsReady, setChartsReady] = useState(false);

	const configured = isEnergyConfigured(config);

	const handleSaveConfig = (next: EnergyConfig) => {
		setConfig(next);
		saveEnergyConfig(next, localStorage);
	};

	// Two-step mount: let the 140ms CSS opening transition finish before
	// initializing heavy Sankey & Canvas charts.
	useEffect(() => {
		let rafId = 0;
		const timer = setTimeout(() => {
			rafId = requestAnimationFrame(() => setChartsReady(true));
		}, DEFERRED_CHARTS_MS);
		return () => {
			clearTimeout(timer);
			cancelAnimationFrame(rafId);
		};
	}, []);

	return (
		<div
			data-state="open"
			className="aurora-panel fixed inset-0 z-[55] bg-zinc-950 flex flex-col overflow-hidden"
		>
			<BillDetailsModal
				open={showBillModal}
				onOpenChange={setShowBillModal}
				config={config}
			/>
			<EnergyDataConfigModal
				open={showConfigModal}
				onOpenChange={setShowConfigModal}
				config={config}
				onSave={handleSaveConfig}
			/>

			{/* Background Ambience (static radial-gradients, zero GPU blur pass) */}
			<div
				className="absolute inset-0 overflow-hidden pointer-events-none"
				style={{
					backgroundImage:
						"radial-gradient(circle at 15% 10%, rgba(59, 130, 246, 0.14), transparent 50%), radial-gradient(circle at 85% 90%, rgba(245, 158, 11, 0.12), transparent 50%)",
				}}
			/>

			{/* Header */}
			<header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-4 sm:py-6 border-b border-white/10 bg-zinc-950/90">
				<div className="flex items-center gap-4">
					<div className="p-3 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-600/20 border border-amber-500/30">
						<Zap className="w-6 h-6 text-amber-400 fill-amber-400" />
					</div>
					<div>
						<h1 className="text-2xl font-light text-white tracking-tight">
							Energy Monitor
						</h1>
						<p className="text-sm text-zinc-400">
							Real-time consumption analysis & fiscal forecasting
						</p>
					</div>
				</div>
				<div className="flex items-center gap-2">
					<button
						type="button"
						aria-label="Configure Energy Sensors"
						onClick={() => setShowConfigModal(true)}
						className="p-3 rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-all border border-white/5 group"
					>
						<Settings2 className="w-6 h-6 group-hover:rotate-45 transition-transform" />
					</button>
					<button
						type="button"
						aria-label="Close Energy Monitor"
						onClick={onClose}
						className="p-3 rounded-full bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-all border border-white/5"
					>
						<X className="w-6 h-6" />
					</button>
				</div>
			</header>

			{/* Content Grid */}
			<main className="relative z-10 flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
				<div className="max-w-[1600px] mx-auto flex flex-col gap-4 sm:gap-6 min-h-full">
					{!configured && (
						<div className="p-5 rounded-3xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-4">
							<div>
								<h2 className="text-sm font-semibold text-amber-200">
									No energy sensors configured
								</h2>
								<p className="text-xs text-amber-100/70 mt-1">
									Link your Home Assistant grid, solar, gas, and device sensors
									to view live consumption and cost estimates.
								</p>
							</div>
							<button
								type="button"
								onClick={() => setShowConfigModal(true)}
								className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400 transition-colors"
							>
								Configure Energy Sensors
							</button>
						</div>
					)}

					{/* Top Row: KPIs */}
					<section className="w-full">
						<EnergyKPICards
							config={config}
							onBillClick={() => setShowBillModal(true)}
						/>
					</section>

					{/* Middle Row: Flow & Trend (deferred mount after opening transition) */}
					<section className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 auto-rows-[minmax(320px,auto)] lg:auto-rows-[auto] lg:h-[400px]">
						{chartsReady ? (
							<>
								<EnergyFlowSankey config={config} />
								<EnergyTrendChart config={config} />
							</>
						) : (
							<>
								<ChartPanelSkeleton title="Energy Flow" />
								<ChartPanelSkeleton title="Trend Master" />
							</>
						)}
					</section>

					{/* Bottom Row: Leaderboard & Insights */}
					<section className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6 auto-rows-[minmax(320px,auto)] lg:auto-rows-[auto] lg:h-[350px]">
						<div className="lg:col-span-2 h-full">
							<DeviceLeaderboard config={config} />
						</div>
						<div className="lg:col-span-1 h-full">
							<InsightLog config={config} />
						</div>
					</section>
				</div>
			</main>
		</div>
	);
}
