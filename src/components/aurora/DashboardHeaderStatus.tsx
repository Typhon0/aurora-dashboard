import {
	type EntityName,
	type FilterByDomain,
	useService,
	useWeather,
} from "@hakit/core";
import {
	Calendar,
	Cloud,
	CloudRain,
	CloudSnow,
	Droplets,
	Eye,
	Gauge as GaugeIcon,
	RotateCcw,
	Save,
	Sun,
	Wind,
	X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ReactECharts } from "@/components/charts/ECharts";
import { useEntitiesByDomain } from "../../hooks/useEntitiesByDomain";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { AuroraErrorBoundary } from "./base/AuroraErrorBoundary";

/** Home Assistant weather states, in the dashboard's French. */
const WEATHER_LABELS: Record<string, string> = {
	"clear-night": "Nuit claire",
	cloudy: "Nuageux",
	exceptional: "Exceptionnel",
	fog: "Brouillard",
	hail: "Grêle",
	lightning: "Orage",
	"lightning-rainy": "Orage pluvieux",
	partlycloudy: "Partiellement nuageux",
	pouring: "Averse",
	rainy: "Pluie",
	snowy: "Neige",
	"snowy-rainy": "Neige mêlée",
	sunny: "Ensoleillé",
	windy: "Vent",
	"windy-variant": "Vent variable",
	unknown: "Inconnu",
};

export const conditionLabel = (condition: string): string =>
	WEATHER_LABELS[condition.toLowerCase()] ?? condition;

function WeatherConditionIcon({
	condition,
	className = "w-4 h-4",
}: {
	condition: string;
	className?: string;
}) {
	const c = condition.toLowerCase();
	if (c.includes("rain") || c.includes("drizzle")) {
		return <CloudRain className={`${className} text-blue-400`} />;
	}
	if (c.includes("snow")) {
		return <CloudSnow className={`${className} text-cyan-300`} />;
	}
	if (c.includes("cloud") || c.includes("fog") || c.includes("overcast")) {
		return <Cloud className={`${className} text-slate-300`} />;
	}
	return <Sun className={`${className} text-amber-400`} />;
}

interface LiveWeatherPillProps {
	entityId: FilterByDomain<EntityName, "weather">;
	dialogOpen: boolean;
	onOpenChange: (open: boolean) => void;
	onVibrate?: () => void;
}

function LiveWeatherPill({
	entityId,
	dialogOpen,
	onOpenChange,
	onVibrate,
}: LiveWeatherPillProps) {
	const weather = useWeather(entityId, { type: "daily" });
	const [tab, setTab] = useState<"details" | "forecast">("details");
	const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);

	const hourlyWeather = useWeather(entityId, { type: "hourly" });

	const currentTemp = weather.attributes?.temperature as number | undefined;
	const condition = String(weather.state || "unknown");
	const humidity = weather.attributes?.humidity as number | undefined;
	const wind = weather.attributes?.wind_speed as number | undefined;
	const pressure = weather.attributes?.pressure as number | undefined;
	const visibility = weather.attributes?.visibility as number | undefined;
	const dailyForecast = weather.forecast?.forecast ?? [];
	const hourlyForecast = hourlyWeather.forecast?.forecast ?? [];

	const selectedDayHourly = useMemo(() => {
		if (selectedDayIdx === null || !dailyForecast[selectedDayIdx]) return [];
		const targetDate = new Date(
			dailyForecast[selectedDayIdx].datetime,
		).toDateString();
		const matching = hourlyForecast.filter(
			(h) => new Date(h.datetime).toDateString() === targetDate,
		);
		return matching.length > 0 ? matching : hourlyForecast.slice(0, 12);
	}, [selectedDayIdx, dailyForecast, hourlyForecast]);

	const hourlyChartOption = useMemo(
		() => ({
			animation: false,
			backgroundColor: "transparent",
			grid: { left: 36, right: 16, top: 20, bottom: 26, containLabel: true },
			xAxis: {
				type: "category",
				data: selectedDayHourly.map((h) =>
					new Date(h.datetime).toLocaleTimeString([], {
						hour: "2-digit",
						minute: "2-digit",
					}),
				),
				axisLine: { lineStyle: { color: "rgba(255,255,255,0.1)" } },
				axisLabel: { color: "rgba(255,255,255,0.45)", fontSize: 10 },
				axisTick: { show: false },
			},
			yAxis: {
				type: "value",
				axisLine: { show: false },
				axisLabel: {
					color: "rgba(255,255,255,0.45)",
					fontSize: 10,
					formatter: "{value}°",
				},
				splitLine: {
					lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" },
				},
			},
			series: [
				{
					type: "line",
					data: selectedDayHourly.map((h) => h.temperature),
					smooth: true,
					symbol: "circle",
					symbolSize: 5,
					itemStyle: { color: "#3b82f6" },
					lineStyle: { width: 2.5, color: "#60a5fa" },
				},
			],
			tooltip: {
				trigger: "axis",
				backgroundColor: "rgba(24,24,27,0.94)",
				borderColor: "rgba(255,255,255,0.12)",
				textStyle: { color: "#fff", fontSize: 12 },
			},
		}),
		[selectedDayHourly],
	);

	return (
		<>
			<button
				type="button"
				onClick={() => {
					onOpenChange(true);
					onVibrate?.();
				}}
				className="flex items-center gap-2 sm:gap-3 px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-zinc-900/90 border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-zinc-800/90 transition-colors cursor-pointer"
			>
				<div className="p-1.5 bg-orange-500/10 rounded-full">
					<WeatherConditionIcon condition={condition} className="w-4 h-4" />
				</div>
				<div className="flex flex-col leading-none gap-0.5 text-left">
					<span className="text-sm font-medium text-white/90">
						{typeof currentTemp === "number"
							? `${Math.round(currentTemp)}°C`
							: "--°"}
					</span>
					<span className="text-[10px] text-white/50 capitalize">
						{conditionLabel(condition)}
					</span>
				</div>
			</button>

			<Dialog open={dialogOpen} onOpenChange={onOpenChange}>
				<DialogContent
					onOpenAutoFocus={(e) => e.preventDefault()}
					onCloseAutoFocus={(e) => e.preventDefault()}
					className="bg-zinc-900/95 ring-1 ring-white/10 ring-inset border border-white/10 shadow-2xl sm:max-w-[500px] sm:rounded-[28px] p-0 overflow-hidden gap-0"
				>
					<DialogHeader className="sr-only">
						<DialogTitle>Weather Details</DialogTitle>
						<DialogDescription>
							Detailed weather information and forecast
						</DialogDescription>
					</DialogHeader>

					<div className="relative pt-8 pb-6 px-6 flex flex-col items-center justify-center border-b border-white/5 bg-gradient-to-br from-blue-500/10 to-transparent">
						<div className="w-20 h-20 rounded-full bg-white/10 flex items-center justify-center mb-4 border border-white/15">
							<WeatherConditionIcon
								condition={condition}
								className="w-10 h-10"
							/>
						</div>
						<h2 className="text-lg font-medium text-white/80 mb-1">
							{weather.attributes?.friendly_name || entityId}
						</h2>
						<span className="text-5xl font-extralight tracking-tighter text-white">
							{typeof currentTemp === "number"
								? `${Math.round(currentTemp)}°`
								: "--°"}
						</span>
						<span className="text-sm text-white/60 font-medium capitalize mt-1">
							{conditionLabel(condition)}
						</span>
					</div>

					<div className="flex p-1 mx-6 my-4 bg-zinc-800/50 rounded-xl border border-white/5">
						<button
							type="button"
							onClick={() => setTab("details")}
							className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
								tab === "details"
									? "bg-zinc-700 text-white"
									: "text-zinc-400 hover:text-zinc-200"
							}`}
						>
							Details
						</button>
						<button
							type="button"
							onClick={() => setTab("forecast")}
							className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
								tab === "forecast"
									? "bg-zinc-700 text-white"
									: "text-zinc-400 hover:text-zinc-200"
							}`}
						>
							Forecast
						</button>
					</div>

					<div className="px-6 pb-8 min-h-[320px]">
						{tab === "details" ? (
							<div className="grid grid-cols-2 gap-3">
								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<Droplets className="w-4 h-4 text-blue-400" />
										<span className="text-xs font-medium">Humidity</span>
									</div>
									<span className="text-2xl font-light text-white">
										{typeof humidity === "number" ? `${humidity}%` : "--"}
									</span>
								</div>
								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<Wind className="w-4 h-4 text-teal-400" />
										<span className="text-xs font-medium">Wind</span>
									</div>
									<span className="text-2xl font-light text-white">
										{typeof wind === "number" ? `${wind} km/h` : "--"}
									</span>
								</div>
								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<GaugeIcon className="w-4 h-4 text-purple-400" />
										<span className="text-xs font-medium">Pressure</span>
									</div>
									<span className="text-2xl font-light text-white">
										{typeof pressure === "number" ? `${pressure} hPa` : "--"}
									</span>
								</div>
								<div className="p-4 rounded-xl bg-white/5 border border-white/5 flex flex-col gap-2">
									<div className="flex items-center gap-2 text-zinc-400">
										<Eye className="w-4 h-4 text-indigo-400" />
										<span className="text-xs font-medium">Visibility</span>
									</div>
									<span className="text-2xl font-light text-white">
										{typeof visibility === "number" ? `${visibility} km` : "--"}
									</span>
								</div>
							</div>
						) : selectedDayIdx === null ? (
							dailyForecast.length === 0 ? (
								<div className="text-center py-12 text-sm text-zinc-500">
									No forecast data reported by Home Assistant.
								</div>
							) : (
								<div className="flex flex-wrap gap-2 justify-center">
									{dailyForecast.slice(0, 7).map((day, index) => (
										<button
											key={day.datetime}
											type="button"
											onClick={() => {
												setSelectedDayIdx(index);
												onVibrate?.();
											}}
											className="w-[82px] p-3.5 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/10 transition-colors flex flex-col items-center gap-2.5"
										>
											<span className="text-xs font-medium text-zinc-400">
												{new Date(day.datetime).toLocaleDateString(undefined, {
													weekday: "short",
												})}
											</span>
											<WeatherConditionIcon
												condition={String(day.condition || "sunny")}
												className="w-6 h-6"
											/>
											<div className="flex flex-col items-center">
												<span className="text-sm font-medium text-white">
													{typeof day.temperature === "number"
														? `${Math.round(day.temperature)}°`
														: "--"}
												</span>
												{typeof day.templow === "number" && (
													<span className="text-xs text-zinc-500">
														{Math.round(day.templow)}°
													</span>
												)}
											</div>
										</button>
									))}
								</div>
							)
						) : (
							<div className="flex flex-col gap-4">
								<div className="flex items-center justify-between">
									<div>
										<h3 className="text-xs font-medium text-zinc-400">
											Hourly Forecast
										</h3>
										<p className="text-sm font-medium text-white">
											{new Date(
												dailyForecast[selectedDayIdx].datetime,
											).toLocaleDateString(undefined, {
												weekday: "long",
											})}
										</p>
									</div>
									<button
										type="button"
										onClick={() => setSelectedDayIdx(null)}
										className="p-2 rounded-lg bg-white/5 hover:bg-white/10"
									>
										<X className="w-4 h-4 text-white/70" />
									</button>
								</div>

								{selectedDayHourly.length > 0 ? (
									<ReactECharts
										option={hourlyChartOption}
										style={{ height: "190px", width: "100%" }}
										opts={{ renderer: "canvas" }}
									/>
								) : (
									<div className="py-12 text-center text-sm text-zinc-500">
										Hourly forecast unavailable for this integration.
									</div>
								)}
							</div>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}

interface NextCalendarPillProps {
	entityId: FilterByDomain<EntityName, "calendar">;
}

function NextCalendarPill({ entityId }: NextCalendarPillProps) {
	const calendarSvc = useService("calendar");
	const [nextEvent, setNextEvent] = useState<{
		summary: string;
		timeLabel: string;
	} | null>(null);

	useEffect(() => {
		let cancelled = false;
		const fetchNextEvent = () => {
			const now = new Date();
			calendarSvc
				.getEvents<
					Record<
						string,
						{ events?: Array<{ summary?: string; start?: string }> }
					>
				>({
					target: entityId,
					serviceData: {
						start_date_time: now.toISOString(),
						duration: { days: 7 },
					},
					returnResponse: true,
				})
				.then((res) => {
					if (cancelled) return;
					const bucket = res?.response?.[entityId];
					const first = bucket?.events?.[0];
					if (!first?.summary) {
						setNextEvent(null);
						return;
					}
					const dt = first.start ? new Date(first.start) : null;
					const timeLabel =
						dt && !Number.isNaN(dt.getTime())
							? dt.toLocaleTimeString([], {
									hour: "2-digit",
									minute: "2-digit",
								})
							: "Upcoming";
					setNextEvent({ summary: first.summary, timeLabel });
				})
				.catch(() => {
					if (!cancelled) setNextEvent(null);
				});
		};

		fetchNextEvent();
		const interval = setInterval(fetchNextEvent, 5 * 60_000);

		return () => {
			cancelled = true;
			clearInterval(interval);
		};
	}, [calendarSvc, entityId]);

	if (!nextEvent) return null;

	return (
		<div className="flex items-center gap-2 sm:gap-3 px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-zinc-900/90 border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
			<div className="p-1.5 bg-blue-500/20 rounded-full">
				<Calendar className="w-4 h-4 text-blue-400" />
			</div>
			<div className="flex flex-col leading-none">
				<span className="text-sm font-medium text-white/90 truncate max-w-[110px] sm:max-w-[160px]">
					{nextEvent.timeLabel}
				</span>
				<span className="text-[10px] text-white/50 truncate max-w-[110px] sm:max-w-[160px]">
					{nextEvent.summary}
				</span>
			</div>
		</div>
	);
}

interface DashboardHeaderStatusProps {
	weatherDialogOpen: boolean;
	onWeatherDialogOpenChange: (open: boolean) => void;
	isEditMode: boolean;
	onResetLayout: () => void;
	onSaveLayout: () => void;
	onVibrate?: () => void;
}

export function DashboardHeaderStatus({
	weatherDialogOpen,
	onWeatherDialogOpenChange,
	isEditMode,
	onResetLayout,
	onSaveLayout,
	onVibrate,
}: DashboardHeaderStatusProps) {
	const weatherEntities = useEntitiesByDomain("weather");
	const calendarEntities = useEntitiesByDomain("calendar");
	const primaryWeather = weatherEntities[0]?.entityId as
		| FilterByDomain<EntityName, "weather">
		| undefined;
	const primaryCalendar = calendarEntities[0]?.entityId as
		| FilterByDomain<EntityName, "calendar">
		| undefined;

	return (
		<div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 mb-4 md:mb-0 md:fixed md:top-6 md:right-6 md:gap-4 z-40">
			{primaryWeather && (
				<AuroraErrorBoundary
					label="Weather"
					fallback={
						<div className="px-4 py-2 rounded-full bg-zinc-900/90 border border-white/15 text-xs text-zinc-400">
							Weather unavailable
						</div>
					}
				>
					<LiveWeatherPill
						entityId={primaryWeather}
						dialogOpen={weatherDialogOpen}
						onOpenChange={onWeatherDialogOpenChange}
						onVibrate={onVibrate}
					/>
				</AuroraErrorBoundary>
			)}

			{primaryCalendar && <NextCalendarPill entityId={primaryCalendar} />}

			{isEditMode && (
				<div className="flex gap-2 ml-2">
					<button
						type="button"
						aria-label="Reset Layout"
						onClick={onResetLayout}
						className="p-2 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30"
					>
						<RotateCcw className="w-4 h-4" />
					</button>
					<button
						type="button"
						aria-label="Save Layout"
						onClick={onSaveLayout}
						className="p-2 rounded-full bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 border border-blue-500/30"
					>
						<Save className="w-4 h-4" />
					</button>
				</div>
			)}
		</div>
	);
}
