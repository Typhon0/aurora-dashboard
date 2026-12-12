import { Clock, Ghost } from "lucide-react";
import { cn } from "../../../lib/utils";

const devices = [
	{
		id: 1,
		name: "Living Room TV",
		status: "On",
		watts: 145,
		kwh: 0.8,
		cost: 0.24,
		type: "media",
	},
	{
		id: 2,
		name: "Fridge",
		status: "Standby",
		watts: 80,
		kwh: 1.2,
		cost: 0.36,
		type: "kitchen",
		vampire: true,
	},
	{
		id: 3,
		name: "Gaming PC",
		status: "On",
		watts: 450,
		kwh: 3.5,
		cost: 1.05,
		type: "media",
	},
	{
		id: 4,
		name: "Washing Machine",
		status: "Off",
		watts: 2,
		kwh: 0.9,
		cost: 0.27,
		type: "appliance",
		vampire: true,
	},
	{
		id: 5,
		name: "Kitchen Spots",
		status: "On",
		watts: 45,
		kwh: 0.3,
		cost: 0.09,
		type: "light",
	},
	{
		id: 6,
		name: "Soundbar",
		status: "Standby",
		watts: 12,
		kwh: 0.1,
		cost: 0.03,
		type: "media",
		vampire: true,
	},
];

export function DeviceLeaderboard() {
	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col overflow-hidden">
			<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">
				Device Leaderboard
			</h3>

			<div className="overflow-auto -mx-2 px-2 [contain:content] will-change-[scroll-position]">
				<table className="w-full text-left border-collapse">
					<thead>
						<tr className="text-xs text-zinc-500 border-b border-white/5">
							<th className="py-2 pl-2 font-medium">Device Name</th>
							<th className="py-2 font-medium">Status</th>
							<th className="py-2 font-medium text-right">Current</th>
							<th className="py-2 font-medium text-right">Total</th>
							<th className="py-2 pr-2 font-medium text-right">Cost</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-white/5">
						{devices.map((dev) => (
							<tr
								key={dev.id}
								className="group hover:bg-white/5 transition-colors"
							>
								<td className="py-3 pl-2">
									<div className="flex items-center gap-2">
										<span className="text-sm text-white/90 font-medium">
											{dev.name}
										</span>
										{dev.vampire && (
											<Ghost
												className="w-3 h-3 text-purple-400 opacity-70"
												aria-label="Phantom Load"
											/>
										)}
									</div>
								</td>
								<td className="py-3">
									<div
										className={cn(
											"inline-flex items-center px-2 py-0.5 rounded-full text-[10px] border",
											dev.status === "On"
												? "bg-green-500/10 text-green-400 border-green-500/20"
												: dev.status === "Standby"
													? "bg-amber-500/10 text-amber-400 border-amber-500/20"
													: "bg-zinc-500/10 text-zinc-500 border-zinc-500/20",
										)}
									>
										{dev.status}
										{dev.status === "On" && (
											<span className="ml-1 text-[9px] opacity-70">2h 15m</span>
										)}
									</div>
								</td>
								<td className="py-3 text-right text-sm text-white/80 tabular-nums">
									{dev.watts} W
								</td>
								<td className="py-3 text-right text-sm text-zinc-400 tabular-nums">
									{dev.kwh} kWh
								</td>
								<td className="py-3 pr-2 text-right text-sm text-white tabular-nums font-medium">
									€{dev.cost.toFixed(2)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	);
}

// --- Insight Log Component ---

const events = [
	{
		id: 1,
		type: "info",
		text: "Washing Machine cycle finished (0.8 kWh used).",
		time: "2m ago",
	},
	{
		id: 2,
		type: "warning",
		text: "Fridge compressor running 20% longer than average.",
		time: "45m ago",
	},
	{
		id: 3,
		type: "critical",
		text: "Unusual Gas usage detected while 'Home' mode is Away.",
		time: "2h ago",
	},
	{ id: 4, type: "info", text: "EV charging completed.", time: "4h ago" },
];

export function InsightLog() {
	return (
		<div className="w-full h-full p-6 rounded-3xl bg-zinc-900/40 backdrop-blur-3xl border border-white/5 ring-1 ring-white/10 flex flex-col overflow-hidden">
			<div className="flex items-center justify-between mb-4">
				<h3 className="text-sm font-medium text-zinc-400 uppercase tracking-wider">
					AI Insight Log
				</h3>
				<span className="px-2 py-0.5 rounded text-[10px] bg-blue-500/10 text-blue-400 border border-blue-500/20">
					Live Feed
				</span>
			</div>

			<div className="flex-1 overflow-auto space-y-3 pr-1 custom-scrollbar [contain:content] will-change-[scroll-position]">
				{events.map((evt) => (
					<div
						key={evt.id}
						className="p-3 rounded-xl bg-white/5 border border-white/5 flex gap-3 hover:bg-white/10 transition-colors cursor-pointer group"
					>
						<div
							className={cn(
								"mt-1 w-2 h-2 rounded-full shrink-0",
								evt.type === "info"
									? "bg-blue-400"
									: evt.type === "warning"
										? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]"
										: "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]",
							)}
						/>
						<div className="flex-1">
							<p className="text-sm text-white/90 leading-snug">{evt.text}</p>
							<div className="flex items-center justify-between mt-2">
								<span className="text-[10px] text-zinc-500 flex items-center gap-1">
									<Clock className="w-3 h-3" /> {evt.time}
								</span>
								{evt.type !== "info" && (
									<button className="text-[10px] font-medium text-white/60 hover:text-white bg-white/5 px-2 py-1 rounded transition-colors">
										Investigate
									</button>
								)}
							</div>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
