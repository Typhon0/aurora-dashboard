import { Flame, Gauge, TrendingUp, Wallet } from "lucide-react";
import type React from "react";
import { cn } from "../../../lib/utils";

// --- KPI Card Wrapper ---
const KPICard = ({
	className,
	title,
	children,
	onClick,
}: {
	className?: string;
	title: string;
	children: React.ReactNode;
	delay?: number;
	onClick?: () => void;
}) => {
	return (
		<div
			onClick={onClick}
			className={cn(
				"relative p-5 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex flex-col gap-3 overflow-hidden",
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

export function EnergyKPICards({ onBillClick }: { onBillClick?: () => void }) {
	return (
		<div className="grid grid-cols-4 gap-6 w-full h-40">
			{/* 1. Real-Time Power Gauge */}
			<KPICard title="Real-Time Power" delay={0.1}>
				<div className="flex items-end justify-between">
					<div>
						<div className="flex items-baseline gap-1">
							<span className="text-4xl font-light text-white tracking-tighter">
								450
							</span>
							<span className="text-sm font-medium text-zinc-500">W</span>
						</div>
						<div className="text-[10px] text-zinc-500 mt-1 flex gap-2">
							<span>Grid: 450W</span>
							<span className="text-green-500/50">Solar: 0W</span>
						</div>
					</div>
					{/* Simple CSS Radial Gauge Visual */}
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
								strokeDasharray="30, 100"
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
			<KPICard title="Today's Cost" delay={0.2}>
				<div className="flex items-end justify-between">
					<div>
						<div className="flex items-baseline gap-1">
							<span className="text-4xl font-light text-white tracking-tighter">
								€2.45
							</span>
						</div>
						<div className="flex items-center gap-1.5 mt-2 px-2 py-1 rounded-full bg-red-500/10 border border-red-500/20 w-fit">
							<Flame className="w-3 h-3 text-red-500 fill-red-500" />
							<span className="text-[10px] text-red-300 font-medium">
								€1.20 / hour
							</span>
						</div>
					</div>
					<div className="p-3 rounded-full bg-white/5 ring-1 ring-white/5">
						<Wallet className="w-5 h-5 text-white/40" />
					</div>
				</div>
			</KPICard>

			{/* 3. Gas Tracker */}
			<KPICard title="Gas Usage" delay={0.3}>
				<div className="flex flex-col gap-1">
					<div className="flex items-baseline gap-1">
						<span className="text-4xl font-light text-white tracking-tighter">
							1.2
						</span>
						<span className="text-sm font-medium text-zinc-500">m³</span>
					</div>
					<div className="flex justify-between items-end">
						<span className="text-xs text-zinc-500">~ 13.4 kWh</span>
						<div className="flex items-center gap-1 text-xs text-emerald-400">
							<TrendingUp className="w-3 h-3 rotate-180" />
							<span>-12% vs yest.</span>
						</div>
					</div>
					{/* Mini sparkline bar */}
					<div className="flex gap-0.5 items-end h-8 mt-1 opacity-50">
						{[
							{ id: "h0", h: 4 },
							{ id: "h1", h: 6 },
							{ id: "h2", h: 3 },
							{ id: "h3", h: 5 },
							{ id: "h4", h: 8 },
							{ id: "h5", h: 4 },
							{ id: "h6", h: 3 },
							{ id: "h7", h: 2 },
							{ id: "h8", h: 4 },
							{ id: "h9", h: 5 },
						].map((bar) => (
							<div
								key={bar.id}
								className="flex-1 bg-white/20 rounded-t-sm"
								style={{ height: `${bar.h * 10}%` }}
							/>
						))}
					</div>
				</div>
			</KPICard>

			{/* 4. Bill Projector */}
			<KPICard title="Projected Bill" delay={0.4} onClick={onBillClick}>
				<div className="flex flex-col gap-3">
					<div className="flex justify-between items-end">
						<div className="flex flex-col">
							<span className="text-sm text-zinc-400">On track for</span>
							<span className="text-2xl font-light text-white">
								€145 <span className="text-sm text-zinc-500">±€10</span>
							</span>
						</div>
						<div className="text-right">
							<span className="text-xs text-zinc-500">Budget</span>
							<div className="text-sm text-white/80">€160.00</div>
						</div>
					</div>
					{/* Progress Bar */}
					<div className="relative h-2 w-full bg-white/5 rounded-full overflow-hidden">
						<div
							className="absolute top-0 left-0 h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full"
							style={{ width: "72%" }}
						/>
						{/* Projected marker */}
						<div
							className="absolute top-0 h-full w-0.5 bg-white/50"
							style={{ left: "90%" }}
						/>
					</div>
					<div className="flex justify-between text-[10px] text-zinc-500 uppercase">
						<span>Current</span>
						<span>Forecast</span>
					</div>
				</div>
			</KPICard>
		</div>
	);
}
