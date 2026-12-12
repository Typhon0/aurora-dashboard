export interface MetricRange {
	min: number;
	max: number;
}

/**
 * Bounds for a tile ring, per device class. A sensor without a class has no
 * meaningful scale, so it gets no ring rather than an invented one.
 */
const RANGES: Record<string, MetricRange> = {
	temperature: { min: 5, max: 30 },
	humidity: { min: 0, max: 100 },
	battery: { min: 0, max: 100 },
	power: { min: 0, max: 3000 },
	energy: { min: 0, max: 50 },
	co2: { min: 400, max: 2000 },
	pm25: { min: 0, max: 100 },
};

export function metricRange(deviceClass?: string): MetricRange | null {
	if (!deviceClass) return null;
	return RANGES[deviceClass] ?? null;
}

/** `21.44` + `°C` → `21.4°C`, without the trailing `.0`. */
export function formatMetric(value: number, unit?: string): string {
	const rounded = Number(value.toFixed(1));
	return `${rounded}${unit ?? ""}`;
}

/** Clamped 0..1 position of a value inside its range, or null without a range. */
export function metricFraction(
	value: number,
	range: MetricRange | null,
): number | null {
	if (!range) return null;
	const span = range.max - range.min;
	if (span <= 0) return null;
	return Math.min(1, Math.max(0, (value - range.min) / span));
}
