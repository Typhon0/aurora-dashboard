import {
	type EntityName,
	type FilterByDomain,
	getSupportedForecastTypes,
	useWeather,
} from "@hakit/core";
import {
	ArrowDown,
	ArrowUp,
	Droplets,
	Eye,
	Gauge as GaugeIcon,
	Maximize2,
	Minimize2,
	Thermometer,
	Wind,
} from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { ReactECharts } from "@/components/charts/ECharts";
import { cn } from "../../lib/utils";
import { buildForecastStrips, weatherIcon } from "../../lib/weather";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { AuroraCard } from "./base/AuroraCard";
import { AuroraErrorBoundary } from "./base/AuroraErrorBoundary";
import { SunTimes } from "./primitives/SunTimes";
import { WeatherStrip } from "./primitives/WeatherStrip";

export type WeatherVariant = "glance" | "forecast" | "dashboard";
export type WeatherSize = "2x1" | "2x2";

interface Props {
	entityId: EntityName;
	className?: string;
	variant?: WeatherVariant;
}

function WeatherHourlyChart({
	entityId,
}: {
	entityId: FilterByDomain<EntityName, "weather">;
}) {
	const hourly = useWeather(entityId, { type: "hourly" });
	const points = (hourly.forecast?.forecast ?? []).slice(0, 12);

	const chartOption = useMemo(
		() => ({
			animation: false,
			grid: { top: 24, right: 16, bottom: 32, left: 36 },
			tooltip: {
				trigger: "axis",
				backgroundColor: "rgba(24, 24, 27, 0.95)",
				borderColor: "rgba(255,255,255,0.1)",
				textStyle: { color: "#fff" },
			},
			xAxis: {
				type: "category",
				data: points.map((d) =>
					new Date(d.datetime).toLocaleTimeString([], {
						hour: "2-digit",
						minute: "2-digit",
					}),
				),
				axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
				axisLabel: { color: "#71717A", fontSize: 11 },
			},
			yAxis: {
				type: "value",
				splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)" } },
				axisLabel: { color: "#71717A", formatter: "{value}°" },
			},
			series: [
				{
					data: points.map((d) => d.temperature),
					type: "line",
					smooth: true,
					symbol: "circle",
					symbolSize: 6,
					lineStyle: { color: "#3B82F6", width: 2.5 },
					itemStyle: { color: "#3B82F6" },
				},
			],
		}),
		[points],
	);

	if (points.length === 0) {
		return (
			<div className="h-[180px] flex items-center justify-center text-xs text-zinc-500">
				No hourly forecast returned by Home Assistant
			</div>
		);
	}

	return (
		<div className="h-[180px]">
			<ReactECharts
				option={chartOption}
				style={{ height: "100%", width: "100%" }}
				opts={{ renderer: "canvas" }}
			/>
		</div>
	);
}

export function AuroraWeatherCard({
	entityId,
	className,
	variant = "dashboard",
}: Props) {
	const weatherEntityId = entityId as FilterByDomain<EntityName, "weather">;
	const entity = useWeather(weatherEntityId, { type: "daily" });
	const temp = entity.attributes?.temperature as number | undefined;
	const cond = String(entity.state || "");
	const humidity = entity.attributes?.humidity as number | undefined;
	const wind = entity.attributes?.wind_speed as number | undefined;
	const pressure = entity.attributes?.pressure as number | undefined;
	const visibility = entity.attributes?.visibility as number | undefined;
	const apparent = entity.attributes?.apparent_temperature as
		| number
		| undefined;
	const sunrise = entity.attributes?.sunrise as string | undefined;
	const sunset = entity.attributes?.sunset as string | undefined;

	const dailyForecast = entity.forecast?.forecast ?? [];
	const hourlyForecast = useWeather(weatherEntityId, { type: "hourly" })
		.forecast?.forecast;
	const supportedTypes = getSupportedForecastTypes(entity);
	const supportsHourly = supportedTypes.includes("hourly");
	const strips = useMemo(
		() => buildForecastStrips(hourlyForecast ?? []),
		[hourlyForecast],
	);
	const dailyStrips = useMemo(
		() => buildForecastStrips(dailyForecast).daily,
		[dailyForecast],
	);

	// State for dialog, tabs, and size configuration
	const [modalOpen, setModalOpen] = useState(false);
	const [activeTab, setActiveTab] = useState<
		"details" | "forecast" | "settings"
	>("details");
	const [configuredSize, setConfiguredSize] = useState<WeatherSize>("2x2");

	// Determine effective variant based on configured size
	const effectiveVariant =
		variant === "glance"
			? "glance"
			: configuredSize === "2x1"
				? "forecast"
				: "dashboard";

	const getWeatherIcon = (condition: string, iconClassName?: string) => {
		const Icon = weatherIcon(condition);
		return <Icon className={iconClassName || "w-6 h-6 text-white"} />;
	};

	const handleCardClick = () => {
		setModalOpen(true);
		if (navigator.vibrate) navigator.vibrate(10);
	};

	const todayHigh = dailyForecast[0]?.temperature;
	const todayLow = dailyForecast[0]?.templow;

	// Detailed Weather Dialog
	const renderDialog = () => (
		<Dialog open={modalOpen} onOpenChange={setModalOpen}>
			<DialogContent
				onOpenAutoFocus={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => e.preventDefault()}
				className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[500px] sm:rounded-[28px] p-0 overflow-hidden gap-0"
			>
				<DialogHeader className="sr-only">
					<DialogTitle>Weather Details</DialogTitle>
					<DialogDescription>
						Detailed weather information and settings
					</DialogDescription>
				</DialogHeader>

				{/* Header - Current Weather Summary */}
				<div className="relative pt-8 pb-6 px-6 flex flex-col items-center justify-center border-b border-white/5 bg-gradient-to-br from-blue-500/10 to-transparent">
					<div className="w-20 h-20 rounded-full bg-white/10 flex items-center justify-center mb-4 border border-white/15">
						{getWeatherIcon(cond, "w-10 h-10 text-white")}
					</div>
					<h2 className="text-lg font-medium text-white/80 mb-1">
						{entity.attributes?.friendly_name || entityId}
					</h2>
					<div className="flex items-baseline gap-2">
						<span className="text-5xl font-extralight tracking-tighter text-white">
							{typeof temp === "number" ? Math.round(temp) : "--"}°
						</span>
					</div>
					<span className="text-sm text-white/60 font-medium capitalize mt-1">
						{cond}
					</span>
				</div>

				{/* Tabs */}
				<div className="flex p-1 mx-6 my-4 bg-zinc-800/50 rounded-xl border border-white/5">
					<button
						type="button"
						onClick={() => setActiveTab("details")}
						className={cn(
							"flex-1 py-2 text-xs font-medium rounded-lg transition-colors",
							activeTab === "details"
								? "bg-zinc-700 text-white shadow-sm"
								: "text-zinc-400 hover:text-zinc-200",
						)}
					>
						Détails
					</button>
					<button
						type="button"
						onClick={() => setActiveTab("forecast")}
						className={cn(
							"flex-1 py-2 text-xs font-medium rounded-lg transition-colors",
							activeTab === "forecast"
								? "bg-zinc-700 text-white shadow-sm"
								: "text-zinc-400 hover:text-zinc-200",
						)}
					>
						Prévisions
					</button>
					<button
						type="button"
						onClick={() => setActiveTab("settings")}
						className={cn(
							"flex-1 py-2 text-xs font-medium rounded-lg transition-colors",
							activeTab === "settings"
								? "bg-zinc-700 text-white shadow-sm"
								: "text-zinc-400 hover:text-zinc-200",
						)}
					>
						Réglages
					</button>
				</div>

				{/* Tab Content */}
				<div className="px-6 pb-8 min-h-[350px] max-h-[60vh] overflow-y-auto [contain:content] will-change-[scroll-position]">
					{activeTab === "details" && (
						<div
							className="aurora-fade-panel flex flex-col gap-6"
							data-state="open"
						>
							<div className="grid grid-cols-2 gap-3">
								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<Droplets className="w-4 h-4 text-blue-400" />
										<span className="text-xs font-medium">Humidity</span>
									</div>
									<span className="text-2xl font-light text-white">
										{humidity ?? "--"}%
									</span>
								</div>

								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<Wind className="w-4 h-4 text-teal-400" />
										<span className="text-xs font-medium">Wind</span>
									</div>
									<span className="text-2xl font-light text-white">
										{wind ?? "--"}{" "}
										<span className="text-sm text-zinc-500">km/h</span>
									</span>
								</div>

								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<GaugeIcon className="w-4 h-4 text-purple-400" />
										<span className="text-xs font-medium">Pressure</span>
									</div>
									<span className="text-2xl font-light text-white">
										{pressure ?? "--"}{" "}
										<span className="text-sm text-zinc-500">hPa</span>
									</span>
								</div>

								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<Eye className="w-4 h-4 text-indigo-400" />
										<span className="text-xs font-medium">Visibility</span>
									</div>
									<span className="text-2xl font-light text-white">
										{visibility ?? "--"}{" "}
										<span className="text-sm text-zinc-500">km</span>
									</span>
								</div>
							</div>

							<div className="p-4 rounded-xl bg-white/5 border border-white/5">
								<h3 className="text-xs font-medium text-zinc-400 mb-3">
									Hourly Temperature
								</h3>
								{supportsHourly ? (
									<AuroraErrorBoundary
										label="Hourly Forecast"
										fallback={
											<div className="h-[180px] flex items-center justify-center text-xs text-zinc-500">
												Hourly forecast unavailable
											</div>
										}
									>
										<WeatherHourlyChart entityId={weatherEntityId} />
									</AuroraErrorBoundary>
								) : (
									<div className="h-[180px] flex items-center justify-center text-xs text-zinc-500">
										Hourly forecast not supported by this integration
									</div>
								)}
							</div>
						</div>
					)}

					{activeTab === "forecast" && (
						<div
							className="aurora-fade-panel flex flex-col gap-3"
							data-state="open"
						>
							<h3 className="text-xs font-medium text-zinc-400 mb-1">
								7-Day Forecast
							</h3>
							{dailyForecast.length === 0 ? (
								<div className="py-12 text-center text-sm text-zinc-500">
									No daily forecast available for this entity.
								</div>
							) : (
								dailyForecast.slice(0, 7).map((day) => {
									const label = new Date(day.datetime).toLocaleDateString(
										undefined,
										{ weekday: "long" },
									);
									return (
										<div
											key={day.datetime}
											className="p-4 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between hover:bg-white/10 transition-colors"
										>
											<div className="flex items-center gap-4 flex-1">
												<div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center">
													{getWeatherIcon(
														String(day.condition || cond),
														"w-5 h-5 text-white",
													)}
												</div>
												<div className="flex flex-col">
													<span className="text-sm font-medium text-white capitalize">
														{label}
													</span>
													<span className="text-xs text-zinc-500 capitalize">
														{day.condition || "--"}
													</span>
												</div>
											</div>
											<div className="flex items-center gap-2">
												<div className="flex items-center gap-1">
													<ArrowUp className="w-3 h-3 text-orange-400" />
													<span className="text-sm font-medium text-white">
														{typeof day.temperature === "number"
															? `${Math.round(day.temperature)}°`
															: "--"}
													</span>
												</div>
												{typeof day.templow === "number" && (
													<div className="flex items-center gap-1">
														<ArrowDown className="w-3 h-3 text-blue-400" />
														<span className="text-sm font-medium text-zinc-400">
															{Math.round(day.templow)}°
														</span>
													</div>
												)}
											</div>
										</div>
									);
								})
							)}
						</div>
					)}

					{activeTab === "settings" && (
						<div
							className="aurora-fade-panel flex flex-col gap-6"
							data-state="open"
						>
							{/* Size Configuration */}
							<div>
								<label className="text-sm font-medium text-zinc-300 mb-3 block">
									Card Size
								</label>
								<div className="grid grid-cols-2 gap-3">
									{/* 2x1 Option */}
									<motion.button
										whileTap={{ scale: 0.96 }}
										onClick={() => {
											setConfiguredSize("2x1");
											if (navigator.vibrate) navigator.vibrate(5);
										}}
										className={cn(
											"p-4 rounded-xl border transition-all duration-300",
											"flex flex-col items-center gap-3",
											configuredSize === "2x1"
												? "bg-blue-500/20 border-blue-500/50 ring-2 ring-blue-500/30"
												: "bg-white/5 border-white/10 hover:border-white/20",
										)}
									>
										<Minimize2
											className={cn(
												"w-6 h-6",
												configuredSize === "2x1"
													? "text-blue-400"
													: "text-zinc-400",
											)}
										/>
										<div className="text-center">
											<div
												className={cn(
													"font-semibold text-sm",
													configuredSize === "2x1"
														? "text-white"
														: "text-zinc-300",
												)}
											>
												Compact
											</div>
											<div className="text-xs text-zinc-500 mt-0.5">
												2×1 Grid
											</div>
										</div>
									</motion.button>

									{/* 2x2 Option */}
									<motion.button
										whileTap={{ scale: 0.96 }}
										onClick={() => {
											setConfiguredSize("2x2");
											if (navigator.vibrate) navigator.vibrate(5);
										}}
										className={cn(
											"p-4 rounded-xl border transition-all duration-300",
											"flex flex-col items-center gap-3",
											configuredSize === "2x2"
												? "bg-blue-500/20 border-blue-500/50 ring-2 ring-blue-500/30"
												: "bg-white/5 border-white/10 hover:border-white/20",
										)}
									>
										<Maximize2
											className={cn(
												"w-6 h-6",
												configuredSize === "2x2"
													? "text-blue-400"
													: "text-zinc-400",
											)}
										/>
										<div className="text-center">
											<div
												className={cn(
													"font-semibold text-sm",
													configuredSize === "2x2"
														? "text-white"
														: "text-zinc-300",
												)}
											>
												Detailed
											</div>
											<div className="text-xs text-zinc-500 mt-0.5">
												2×2 Grid
											</div>
										</div>
									</motion.button>
								</div>
							</div>

							{/* Preview Description */}
							<div className="p-4 bg-black/20 rounded-xl border border-white/5">
								<h4 className="text-xs font-medium text-zinc-300 mb-2">
									Layout Preview
								</h4>
								<p className="text-xs text-zinc-400 leading-relaxed">
									{configuredSize === "2x1"
										? "Compact layout with current weather and hourly forecast strip at the bottom."
										: "Full detailed layout with large temperature display, current stats, and 4-day forecast grid."}
								</p>
							</div>

							{/* Entity Info */}
							<div className="p-4 bg-white/5 rounded-xl border border-white/5">
								<h4 className="text-xs font-medium text-zinc-300 mb-2">
									Entity Info
								</h4>
								<div className="space-y-1 text-xs text-zinc-500 font-mono">
									<div>ID: {entityId}</div>
									<div>State: {entity.state}</div>
								</div>
							</div>
						</div>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);

	// 1. Glance (1x1) - Minimal
	if (effectiveVariant === "glance") {
		return (
			<>
				<motion.div whileTap={{ scale: 0.96 }} onClick={handleCardClick}>
					<AuroraCard
						className={cn(
							"relative overflow-hidden flex flex-col items-center justify-center p-4 h-full cursor-pointer",
							className,
						)}
					>
						{/* Background Glow */}
						<div className="absolute inset-0 bg-gradient-to-br from-blue-500/10 to-transparent opacity-50" />

						<div className="relative z-10 flex flex-col items-center gap-2">
							<div className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-md flex items-center justify-center shadow-lg border border-white/5">
								{getWeatherIcon(cond, "w-6 h-6 text-white")}
							</div>
							<span className="text-4xl font-light text-white tracking-tighter">
								{typeof temp === "number" ? Math.round(temp) : "--"}°
							</span>
							<span className="text-xs font-medium text-white/60 uppercase tracking-wider">
								{cond}
							</span>
						</div>
					</AuroraCard>
				</motion.div>
				{renderDialog()}
			</>
		);
	}

	// 2. Forecast (2x1) - Side-by-side or Top/Bottom
	if (effectiveVariant === "forecast") {
		return (
			<>
				<motion.div whileTap={{ scale: 0.98 }} onClick={handleCardClick}>
					<AuroraCard
						className={cn(
							"relative overflow-hidden flex flex-col p-0 h-full cursor-pointer",
							className,
						)}
					>
						<div className="flex-1 p-5 flex items-center justify-between bg-gradient-to-br from-blue-500/5 to-transparent">
							{/* Left: Current */}
							<div className="flex flex-col">
								<div className="flex items-center gap-3 mb-1">
									{getWeatherIcon(cond, "w-8 h-8 text-white")}
									<span className="text-4xl font-light text-white tracking-tighter">
										{typeof temp === "number" ? Math.round(temp) : "--"}°
									</span>
								</div>
								<span className="text-sm text-white/60 font-medium capitalize">
									{cond}
								</span>
							</div>

							{/* Right: Min/Max or Humidity */}
							<div className="flex flex-col items-end gap-1">
								{humidity !== undefined && (
									<div className="flex items-center gap-1.5 text-xs text-white/70 bg-white/5 px-2 py-1 rounded-md">
										<Droplets className="w-3 h-3 text-blue-300" /> {humidity}%
									</div>
								)}
								{wind !== undefined && (
									<div className="flex items-center gap-1.5 text-xs text-white/70 bg-white/5 px-2 py-1 rounded-md">
										<Wind className="w-3 h-3 text-teal-300" /> {wind}
									</div>
								)}
							</div>
						</div>

						{/* Bottom: Horizontal Daily Preview */}
						<div className="h-[70px] bg-black/25 flex items-center justify-between px-4">
							{dailyForecast.length === 0 ? (
								<span className="text-xs text-white/40 mx-auto">
									No forecast available
								</span>
							) : (
								dailyForecast.slice(0, 4).map((f) => (
									<div
										key={f.datetime}
										className="flex flex-col items-center gap-1"
									>
										<span className="text-[10px] text-white/50 uppercase">
											{new Date(f.datetime).toLocaleDateString(undefined, {
												weekday: "short",
											})}
										</span>
										{getWeatherIcon(
											String(f.condition || cond),
											"w-4 h-4 text-white",
										)}
										<span className="text-xs font-medium text-white">
											{typeof f.temperature === "number"
												? `${Math.round(f.temperature)}°`
												: "--"}
										</span>
									</div>
								))
							)}
						</div>
					</AuroraCard>
				</motion.div>
				{renderDialog()}
			</>
		);
	}

	// 3. Dashboard (2x2) - The Full Experience
	return (
		<>
			<motion.div whileTap={{ scale: 0.98 }} onClick={handleCardClick}>
				<AuroraCard
					className={cn(
						"flex flex-col justify-between overflow-hidden relative h-full p-0 cursor-pointer",
						className,
					)}
				>
					{/* Ambient Background Glow (radial-gradient, zero GPU blur pass) */}
					<div
						className="absolute inset-0 pointer-events-none"
						style={{
							backgroundImage:
								"radial-gradient(circle at 90% 10%, rgba(249, 115, 22, 0.16), transparent 55%), radial-gradient(circle at 10% 90%, rgba(59, 130, 246, 0.12), transparent 55%)",
						}}
					/>

					<div className="p-6 pb-2 flex-1 flex flex-col relative z-10">
						{/* Header: Location */}
						<div className="flex justify-between items-start">
							<div className="flex flex-col">
								<h3 className="text-white text-lg font-medium tracking-wide">
									{entity.attributes?.friendly_name || entityId}
								</h3>
								<span className="text-white/60 text-sm font-medium capitalize">
									{cond}
								</span>
							</div>
							{/* Main Icon - Top Right */}
							<div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center border border-white/10">
								{getWeatherIcon(cond, "w-5 h-5 text-white")}
							</div>
						</div>

						{/* Big Temperature Display */}
						<div className="flex-1 flex flex-col justify-center py-4">
							<div className="flex items-baseline gap-2">
								<span className="text-[5rem] leading-none font-extralight tracking-tighter text-white">
									{typeof temp === "number" ? Math.round(temp) : "--"}°
								</span>
							</div>

							{/* High / Low + Details */}
							{(typeof todayHigh === "number" ||
								typeof todayLow === "number") && (
								<div className="flex items-center gap-4 mt-2">
									<div className="flex items-center gap-3 text-sm text-white/80">
										{typeof todayHigh === "number" && (
											<span className="flex items-center">
												<ArrowUp className="w-3 h-3 mr-1 text-white/60" />{" "}
												{Math.round(todayHigh)}°
											</span>
										)}
										{typeof todayLow === "number" && (
											<span className="flex items-center">
												<ArrowDown className="w-3 h-3 mr-1 text-white/60" />{" "}
												{Math.round(todayLow)}°
											</span>
										)}
									</div>
								</div>
							)}
						</div>

						{/* Secondary Stats (Wind/Humidity) inline pill */}
						<div className="flex items-center gap-2 mt-2">
							{humidity !== undefined && (
								<div className="px-3 py-1.5 rounded-full bg-white/5 border border-white/5 flex items-center gap-2">
									<Droplets className="w-3 h-3 text-blue-300" />
									<span className="text-xs text-white/90 font-medium">
										{humidity}%
									</span>
								</div>
							)}
							{wind !== undefined && (
								<div className="px-3 py-1.5 rounded-full bg-white/5 border border-white/5 flex items-center gap-2">
									<Wind className="w-3 h-3 text-teal-300" />
									<span className="text-xs text-white/90 font-medium">
										{wind} km/h
									</span>
								</div>
							)}
							{typeof apparent === "number" && (
								<div className="px-3 py-1.5 rounded-full bg-white/5 border border-white/5 flex items-center gap-2">
									<Thermometer className="w-3 h-3 text-orange-300" />
									<span className="text-xs text-white/90 font-medium">
										Feels {Math.round(apparent)}°
									</span>
								</div>
							)}
						</div>
						<div className="mt-2">
							<SunTimes sunrise={sunrise} sunset={sunset} />
						</div>
					</div>

					{/* Separator */}
					<div className="h-px bg-gradient-to-r from-transparent via-white/20 to-transparent w-full" />

					{/* Forecast Footer: next hours over the next days */}
					<div className="bg-black/20 p-4 flex flex-col gap-3">
						{supportsHourly && strips.hourly.length > 0 ? (
							<WeatherStrip items={strips.hourly} />
						) : null}
						{dailyForecast.length === 0 ? (
							<div className="text-center text-xs text-white/40 py-2">
								No daily forecast available
							</div>
						) : (
							<WeatherStrip items={dailyStrips} />
						)}
					</div>
				</AuroraCard>
			</motion.div>
			{renderDialog()}
		</>
	);
}
