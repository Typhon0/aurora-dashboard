import { useEffect, useRef, useState } from "react";
import type { AreaPoint } from "../components/charts/CanvasAreaChart";

export interface RawHistoryItem {
	s?: string;
	lc?: number;
	lu?: number;
}

export interface RawTimelineItem {
	state?: string;
	last_changed?: number;
}

export interface HistoryStats {
	min: number;
	max: number;
	avg: number;
	trend: number;
}

function formatTimestamp(ms: number, period: "24h" | "7d"): string {
	const d = new Date(ms);
	if (period === "7d") {
		return d.toLocaleDateString([], { weekday: "short", hour: "2-digit" });
	}
	return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function extractNumericHistoryPoints(
	entityHistory: RawHistoryItem[] | undefined,
	timeline: RawTimelineItem[] | undefined,
	period: "24h" | "7d" = "24h",
): AreaPoint[] {
	const fromRaw = (entityHistory ?? [])
		.map((item) => {
			const val = Number.parseFloat(String(item.s ?? ""));
			const tsSec = item.lc ?? item.lu;
			if (Number.isNaN(val) || typeof tsSec !== "number") return null;
			return { time: formatTimestamp(tsSec * 1000, period), value: val };
		})
		.filter((pt): pt is { time: string; value: number } => pt !== null);

	if (fromRaw.length > 0) return fromRaw;

	return (timeline ?? [])
		.map((item) => {
			const val = Number.parseFloat(String(item.state ?? ""));
			if (Number.isNaN(val) || typeof item.last_changed !== "number")
				return null;
			return {
				time: formatTimestamp(item.last_changed, period),
				value: val,
			};
		})
		.filter((pt): pt is { time: string; value: number } => pt !== null);
}

export function extractBinaryHistoryPoints(
	entityHistory: RawHistoryItem[] | undefined,
	timeline: RawTimelineItem[] | undefined,
	activeStates: string[] = ["on", "open", "unlocked", "detected", "unsafe"],
): AreaPoint[] {
	const fromRaw = (entityHistory ?? [])
		.map((item) => {
			const tsSec = item.lc ?? item.lu;
			if (!item.s || typeof tsSec !== "number") return null;
			return {
				time: formatTimestamp(tsSec * 1000, "24h"),
				value: activeStates.includes(item.s) ? 1 : 0,
			};
		})
		.filter((pt): pt is { time: string; value: number } => pt !== null);

	if (fromRaw.length > 0) return fromRaw;

	return (timeline ?? [])
		.map((item) => {
			if (!item.state || typeof item.last_changed !== "number") return null;
			return {
				time: formatTimestamp(item.last_changed, "24h"),
				value: activeStates.includes(item.state) ? 1 : 0,
			};
		})
		.filter((pt): pt is { time: string; value: number } => pt !== null);
}

export function computeHistoryStats(points: AreaPoint[]): HistoryStats | null {
	if (points.length === 0) return null;
	let min = points[0].value;
	let max = points[0].value;
	let sum = 0;
	for (const pt of points) {
		if (pt.value < min) min = pt.value;
		if (pt.value > max) max = pt.value;
		sum += pt.value;
	}
	return {
		min,
		max,
		avg: sum / points.length,
		trend: points[points.length - 1].value - points[0].value,
	};
}

export interface LiveSamplePoint extends AreaPoint {
	id: string;
}

let liveSampleCounter = 0;

/**
 * Assigns deterministic unique React keys to items that may share identical timestamps.
 */
export function withUniqueLogKeys<
	T extends { when: number; state?: string; message?: string; name?: string },
>(items: readonly T[]): Array<{ key: string; entry: T }> {
	const counts = new Map<string, number>();
	return items.map((entry) => {
		const base = `${entry.when}-${entry.state ?? entry.message ?? entry.name ?? "event"}`;
		const seq = (counts.get(base) ?? 0) + 1;
		counts.set(base, seq);
		return { key: `${base}#${seq}`, entry };
	});
}

/**
 * Buffers live in-session value changes in memory for lightweight closed-tile
 * sparklines without opening any background Recorder history subscriptions.
 */
export function useLiveSampleHistory(
	entityId: string,
	numericValue: number | null,
	maxPoints = 20,
	minIntervalMs = 5000,
): LiveSamplePoint[] {
	const [samples, setSamples] = useState<LiveSamplePoint[]>([]);
	const lastEntityIdRef = useRef(entityId);
	const lastSampleAtRef = useRef(0);

	useEffect(() => {
		if (lastEntityIdRef.current !== entityId) {
			lastEntityIdRef.current = entityId;
			lastSampleAtRef.current = 0;
			setSamples([]);
		}
		if (numericValue === null || Number.isNaN(numericValue)) return;

		// A sensor can publish several times per second; the sparkline only
		// needs a point every few seconds, and each extra one costs a render.
		const now = Date.now();
		if (
			lastSampleAtRef.current !== 0 &&
			now - lastSampleAtRef.current < minIntervalMs
		) {
			return;
		}
		lastSampleAtRef.current = now;

		setSamples((prev) => {
			const label = new Date().toLocaleTimeString([], {
				hour: "2-digit",
				minute: "2-digit",
			});
			liveSampleCounter += 1;
			const next = [
				...prev,
				{
					id: `${entityId}-${liveSampleCounter}`,
					time: label,
					value: numericValue,
				},
			];
			return next.length > maxPoints ? next.slice(-maxPoints) : next;
		});
	}, [entityId, numericValue, maxPoints, minIntervalMs]);

	return samples;
}
