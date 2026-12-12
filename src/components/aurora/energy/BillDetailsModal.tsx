import {
	ArrowUpRight,
	Bell,
	Calendar,
	ChevronLeft,
	Download,
	FileText,
	Flame,
	Settings,
	TrendingDown,
	Wallet,
	Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ReactECharts } from "../../charts/ECharts";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../../ui/dialog";

interface BillDetailsModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

const breakdownData = [
	{ name: "Electricity", value: 85.4, color: "#3b82f6" },
	{ name: "Gas", value: 42.1, color: "#f59e0b" },
	{ name: "Grid Fees", value: 12.5, color: "#8b5cf6" },
	{ name: "Taxes", value: 21.0, color: "#ef4444" },
];

export function BillDetailsModal({
	open,
	onOpenChange,
}: BillDetailsModalProps) {
	const [view, setView] = useState<"details" | "settings">("details");
	const [budget, setBudget] = useState(160);
	const total = breakdownData.reduce((acc, item) => acc + item.value, 0);

	const pieOption = useMemo(
		() => ({
			animation: false,
			tooltip: {
				trigger: "item",
				backgroundColor: "#18181b",
				borderColor: "#27272a",
				borderWidth: 1,
				textStyle: { color: "#ffffff", fontSize: 12 },
				formatter: (params: { name: string; value: number }) =>
					`${params.name}: €${params.value.toFixed(2)}`,
			},
			series: [
				{
					type: "pie",
					radius: ["68%", "92%"],
					padAngle: 4,
					label: { show: false },
					labelLine: { show: false },
					itemStyle: { borderWidth: 0 },
					data: breakdownData.map((entry) => ({
						name: entry.name,
						value: entry.value,
						itemStyle: { color: entry.color },
					})),
				},
			],
		}),
		[],
	);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="z-[60] bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/5 shadow-2xl sm:max-w-[800px] sm:rounded-[32px] p-0 overflow-hidden gap-0">
				<DialogHeader className="sr-only">
					<DialogTitle>Bill Details</DialogTitle>
					<DialogDescription>
						Detailed breakdown of current month's energy costs
					</DialogDescription>
				</DialogHeader>

				<div className="flex h-[600px]">
					{/* Left Sidebar: Summary & History */}
					<div className="w-[300px] bg-white/5 border-r border-white/5 p-6 flex flex-col relative overflow-hidden transition-all duration-500">
						{/* Ambient Background (radial-gradient, zero GPU blur pass) */}
						<div
							className="absolute top-0 left-0 w-full h-[220px] pointer-events-none"
							style={{
								backgroundImage:
									"radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.16), transparent 70%)",
							}}
						/>

						{/* Sidebar Content Switcher */}
						<div className="relative z-10 flex-1 flex flex-col">
							{view === "details" ? (
								<>
									<div className="mb-8">
										<div className="flex items-center justify-between mb-2">
											<div className="flex items-center gap-3">
												<div className="p-2 rounded-xl bg-white/5 ring-1 ring-white/10">
													<FileText className="w-5 h-5 text-white/80" />
												</div>
												<span className="text-sm font-medium text-white/60">
													January 2026
												</span>
											</div>
											<button
												onClick={() => setView("settings")}
												className="p-2 rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-colors"
											>
												<Settings className="w-4 h-4" />
											</button>
										</div>
										<h2 className="text-4xl font-light text-white tracking-tight mt-4">
											€{total.toFixed(2)}
										</h2>
										<div className="flex items-center gap-2 mt-2">
											<span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-xs border border-emerald-500/20 flex items-center gap-1">
												<TrendingDown className="w-3 h-3" /> 4.2%
											</span>
											<span className="text-xs text-zinc-500">
												vs last month
											</span>
										</div>
									</div>

									<div className="space-y-4 flex-1 overflow-y-auto pr-2 custom-scrollbar">
										<h3 className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
											Previous Bills
										</h3>
										{[
											{ month: "December", amount: "168.40", status: "Paid" },
											{ month: "November", amount: "154.20", status: "Paid" },
											{ month: "October", amount: "132.90", status: "Paid" },
											{ month: "September", amount: "128.50", status: "Paid" },
											{ month: "August", amount: "115.20", status: "Paid" },
										].map((bill) => (
											<div
												key={bill.month}
												className="flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 transition-colors cursor-pointer group"
											>
												<div className="flex flex-col">
													<span className="text-sm text-white/80">
														{bill.month}
													</span>
													<span className="text-[10px] text-zinc-500">
														{bill.status}
													</span>
												</div>
												<div className="flex items-center gap-2">
													<span className="text-sm text-zinc-400 group-hover:text-white transition-colors">
														€{bill.amount}
													</span>
													<ArrowUpRight className="w-3 h-3 text-zinc-600 group-hover:text-white/50" />
												</div>
											</div>
										))}
									</div>

									<button className="mt-6 w-full py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-sm font-medium text-white transition-all flex items-center justify-center gap-2 group">
										<Download className="w-4 h-4 text-zinc-400 group-hover:text-white transition-colors" />
										Download PDF
									</button>
								</>
							) : (
								<>
									<div className="mb-8">
										<button
											onClick={() => setView("details")}
											className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors mb-6 group"
										>
											<ChevronLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
											Back to Details
										</button>
										<h2 className="text-2xl font-light text-white tracking-tight">
											Configuration
										</h2>
										<p className="text-sm text-zinc-500 mt-2">
											Manage budgets, billing cycles, and alert thresholds.
										</p>
									</div>

									{/* Sidebar visual cues for settings */}
									<div className="space-y-6">
										<div className="p-4 rounded-2xl bg-white/5 border border-white/5">
											<div className="flex items-center gap-3 mb-2">
												<Wallet className="w-4 h-4 text-emerald-400" />
												<span className="text-xs font-medium text-zinc-300">
													Active Plan
												</span>
											</div>
											<div className="text-sm text-white font-medium">
												EcoSaver Plus
											</div>
											<div className="text-xs text-zinc-500">
												Expires Dec 2026
											</div>
										</div>

										<div className="p-4 rounded-2xl bg-white/5 border border-white/5">
											<div className="flex items-center gap-3 mb-2">
												<Calendar className="w-4 h-4 text-blue-400" />
												<span className="text-xs font-medium text-zinc-300">
													Next Invoice
												</span>
											</div>
											<div className="text-sm text-white font-medium">
												Feb 1, 2026
											</div>
											<div className="text-xs text-zinc-500">
												Auto-Pay Enabled
											</div>
										</div>
									</div>
								</>
							)}
						</div>
					</div>

					{/* Right Side: Content Area */}
					<div className="flex-1 p-8 flex flex-col relative overflow-hidden">
						{view === "details" ? (
							<div className="flex-1 flex flex-col h-full">
								<div className="flex items-center justify-between mb-8">
									<h3 className="text-lg font-light text-white">
										Cost Breakdown
									</h3>
									<span className="text-xs text-zinc-500">
										Billing Cycle: Jan 1 - Jan 31
									</span>
								</div>

								{/* Chart Section */}
								<div className="flex-1 flex items-center gap-8 min-h-0">
									<div className="w-[240px] h-[240px] relative">
										<ReactECharts
											option={pieOption}
											style={{ width: "100%", height: "100%" }}
											opts={{ renderer: "canvas" }}
										/>
										{/* Center Text */}
										<div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none">
											<span className="text-xs text-zinc-500">Total</span>
											<span className="text-xl font-medium text-white">
												€{total.toFixed(0)}
											</span>
										</div>
									</div>

									{/* Legend / Details List */}
									<div className="flex-1 space-y-3">
										{breakdownData.map((item) => (
											<div
												key={item.name}
												className="flex items-center justify-between p-3 rounded-lg border border-white/5 bg-white/[0.02]"
											>
												<div className="flex items-center gap-3">
													<div
														className="w-3 h-3 rounded-full"
														style={{ backgroundColor: item.color }}
													/>
													<span className="text-sm text-zinc-300">
														{item.name}
													</span>
												</div>
												<span className="text-sm font-medium text-white">
													€{item.value.toFixed(2)}
												</span>
											</div>
										))}
										<div className="pt-4 mt-4 border-t border-white/10">
											<div className="flex items-center justify-between">
												<span className="text-sm text-zinc-500">
													Projected Savings
												</span>
												<span className="text-sm font-medium text-emerald-400">
													-€12.50
												</span>
											</div>
											<p className="text-[10px] text-zinc-600 mt-1">
												Based on "Eco" mode schedule optimization.
											</p>
										</div>
									</div>
								</div>

								{/* Usage Metrics Mini-Cards */}
								<div className="grid grid-cols-2 gap-4 mt-8">
									<div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/10 flex items-center gap-4">
										<div className="p-2 rounded-full bg-blue-500/20">
											<Zap className="w-5 h-5 text-blue-400" />
										</div>
										<div>
											<span className="text-xs text-blue-300/70 block">
												Total kWh
											</span>
											<span className="text-lg font-medium text-blue-100">
												428 kWh
											</span>
										</div>
									</div>
									<div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/10 flex items-center gap-4">
										<div className="p-2 rounded-full bg-amber-500/20">
											<Flame className="w-5 h-5 text-amber-400" />
										</div>
										<div>
											<span className="text-xs text-amber-300/70 block">
												Total Gas
											</span>
											<span className="text-lg font-medium text-amber-100">
												42 m³
											</span>
										</div>
									</div>
								</div>
							</div>
						) : (
							<div className="flex-1 flex flex-col gap-6">
								<h3 className="text-lg font-light text-white mb-2">
									Budget & Alerts
								</h3>

								{/* Budget Slider */}
								<div className="p-6 rounded-3xl bg-white/5 border border-white/5">
									<div className="flex justify-between items-center mb-6">
										<div>
											<label className="text-sm text-white font-medium">
												Monthly Budget Limit
											</label>
											<p className="text-xs text-zinc-500">
												Notifications triggered at 80%
											</p>
										</div>
										<span className="text-2xl font-light text-white">
											€{budget}
										</span>
									</div>
									<input
										type="range"
										min="50"
										max="500"
										step="10"
										value={budget}
										onChange={(e) => setBudget(Number(e.target.value))}
										className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-white"
									/>
									<div className="flex justify-between mt-2 text-[10px] text-zinc-600 uppercase tracking-widest font-medium">
										<span>€50</span>
										<span>€500</span>
									</div>
								</div>

								{/* Toggle Settings */}
								<div className="grid grid-cols-2 gap-4">
									<div className="p-4 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between">
										<div className="flex flex-col gap-1">
											<div className="flex items-center gap-2">
												<Bell className="w-4 h-4 text-amber-400" />
												<span className="text-sm text-white">
													Budget Alerts
												</span>
											</div>
											<span className="text-xs text-zinc-500">
												Push notification
											</span>
										</div>
										<div className="w-10 h-6 rounded-full bg-emerald-500 p-1 cursor-pointer">
											<div className="w-4 h-4 rounded-full bg-white shadow-sm translate-x-4" />
										</div>
									</div>

									<div className="p-4 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between">
										<div className="flex flex-col gap-1">
											<div className="flex items-center gap-2">
												<Zap className="w-4 h-4 text-blue-400" />
												<span className="text-sm text-white">
													Smart Shedding
												</span>
											</div>
											<span className="text-xs text-zinc-500">
												Auto-dim at limit
											</span>
										</div>
										<div className="w-10 h-6 rounded-full bg-zinc-700 p-1 cursor-pointer">
											<div className="w-4 h-4 rounded-full bg-white/50 shadow-sm" />
										</div>
									</div>
								</div>

								<div className="h-px w-full bg-white/5 my-2" />

								<h3 className="text-lg font-light text-white mb-2">
									Billing Parameters
								</h3>

								<div className="space-y-3">
									<div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/5">
										<span className="text-sm text-zinc-300">
											Billing Cycle Start
										</span>
										<select className="bg-transparent text-sm text-white border-none outline-none text-right cursor-pointer">
											<option>1st of month</option>
											<option>15th of month</option>
										</select>
									</div>
									<div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/5">
										<span className="text-sm text-zinc-300">Currency</span>
										<select className="bg-transparent text-sm text-white border-none outline-none text-right cursor-pointer">
											<option>EUR (€)</option>
											<option>USD ($)</option>
											<option>GBP (£)</option>
										</select>
									</div>
								</div>
							</div>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
