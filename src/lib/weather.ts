import {
	Cloud,
	CloudDrizzle,
	CloudLightning,
	CloudRain,
	CloudSnow,
	type LucideIcon,
	Sun,
} from "lucide-react";
import type { StripItem } from "../components/aurora/primitives/WeatherStrip";

export interface ForecastPoint {
	datetime: string;
	temperature?: number;
	templow?: number;
	condition?: string;
}

/** Same condition mapping the weather card uses, as a component to render. */
export function weatherIcon(condition: string): LucideIcon {
	const c = condition.toLowerCase();
	if (c.includes("rain")) return CloudRain;
	if (c.includes("drizzle")) return CloudDrizzle;
	if (c.includes("snow")) return CloudSnow;
	if (c.includes("thunder") || c.includes("storm")) return CloudLightning;
	if (c.includes("cloud") || c.includes("fog")) return Cloud;
	return Sun;
}

const degrees = (value?: number) =>
	typeof value === "number" && Number.isFinite(value)
		? `${Math.round(value)}°`
		: null;

const hourLabel = (datetime: string, index: number) => {
	if (index === 0) return "Now";
	const date = new Date(datetime);
	if (Number.isNaN(date.getTime())) return "";
	return `${String(date.getHours()).padStart(2, "0")}h`;
};

const dayLabel = (datetime: string) => {
	const date = new Date(datetime);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString("en-GB", { weekday: "short" });
};

/**
 * Two strips from one forecast list. Each half is only meaningful for a
 * forecast of its own cadence: pass the hourly list and read `hourly`, pass the
 * daily list and read `daily` (today is skipped, it is already in the header).
 * A point without a temperature is dropped rather than shown as a placeholder,
 * so an incomplete forecast reads as a shorter row.
 */
export function buildForecastStrips(
	forecast: ForecastPoint[],
	hours = 6,
): { hourly: StripItem[]; daily: StripItem[] } {
	const hourly: StripItem[] = [];
	for (const [index, point] of forecast.slice(0, hours).entries()) {
		const primary = degrees(point.temperature);
		if (!primary) continue;
		hourly.push({
			key: `hour-${point.datetime}`,
			label: hourLabel(point.datetime, index),
			icon: weatherIcon(point.condition ?? ""),
			primary,
		});
	}

	const daily: StripItem[] = [];
	for (const point of forecast.slice(1, 4)) {
		const primary = degrees(point.temperature);
		if (!primary) continue;
		daily.push({
			key: `day-${point.datetime}`,
			label: dayLabel(point.datetime),
			icon: weatherIcon(point.condition ?? ""),
			primary,
			secondary: degrees(point.templow) ?? undefined,
		});
	}

	return { hourly, daily };
}
