import { describe, expect, it } from "vitest";
import { formatElapsed } from "@/lib/elapsed";
import { brandIcon, entityIcon } from "@/lib/entityIcon";
import { formatMetric, metricFraction, metricRange } from "@/lib/metrics";
import { labelFor } from "@/lib/stateLabels";

describe("entityIcon", () => {
	it("uses one icon per domain", () => {
		expect(entityIcon("light.a")).toBe(entityIcon("light.b"));
		expect(entityIcon("sensor.t", "temperature")).not.toBe(
			entityIcon("sensor.h", "humidity"),
		);
		expect(entityIcon("water_heater.tank")).toBeDefined();
		expect(entityIcon("nonsense.thing")).toBeDefined();
	});
});

describe("brandIcon", () => {
	it("recognises an app and falls back to the domain icon", () => {
		expect(
			brandIcon({ appName: "Spotify", entityId: "media_player.x" }).label,
		).toBe("Spotify");
		expect(brandIcon({ entityId: "media_player.x" }).label).toBe("");
	});
});

describe("labelFor", () => {
	it("reads binary classes physically", () => {
		expect(
			labelFor({
				entity_id: "binary_sensor.door",
				state: "on",
				attributes: { device_class: "door" },
			}),
		).toBe("Open");
		expect(
			labelFor({
				entity_id: "binary_sensor.motion",
				state: "off",
				attributes: { device_class: "motion" },
			}),
		).toBe("Clear");
	});

	it("hides raw integration states", () => {
		expect(
			labelFor({ entity_id: "light.x", state: "unavailable", attributes: {} }),
		).toBe("Offline");
		expect(
			labelFor({ entity_id: "light.x", state: "unknown", attributes: {} }),
		).toBe("—");
		expect(
			labelFor({ entity_id: "timer.t", state: "active", attributes: {} }),
		).toBe("Running");
		expect(
			labelFor({ entity_id: "script.s", state: "off", attributes: {} }),
		).toBe("Run");
	});
});

describe("metrics", () => {
	it("bounds a ring by device class", () => {
		expect(metricRange("temperature")).toEqual({ min: 5, max: 30 });
		expect(metricRange("humidity")).toEqual({ min: 0, max: 100 });
		expect(metricRange(undefined)).toBeNull();
		expect(metricRange("signal_strength")).toBeNull();
	});

	it("places a value inside its range", () => {
		expect(metricFraction(5, { min: 5, max: 30 })).toBe(0);
		expect(metricFraction(30, { min: 5, max: 30 })).toBe(1);
		expect(metricFraction(17.5, { min: 5, max: 30 })).toBeCloseTo(0.5);
		expect(metricFraction(10, null)).toBeNull();
		expect(metricFraction(10, { min: 5, max: 5 })).toBeNull();
	});

	it("formats a value with its unit", () => {
		expect(formatMetric(21.44, "°C")).toBe("21.4°C");
		expect(formatMetric(0, "W")).toBe("0W");
		expect(formatMetric(20, "%")).toBe("20%");
	});
});

describe("formatElapsed", () => {
	const now = new Date("2026-12-12T12:00:00Z").getTime();

	it("counts hours then days", () => {
		expect(formatElapsed("2026-12-11T17:00:00Z", now)).toBe("19h");
		expect(formatElapsed("2026-12-09T12:00:00Z", now)).toBe("3j");
		expect(formatElapsed("2026-12-12T11:30:00Z", now)).toBe("30m");
	});

	it("returns nothing for a missing timestamp", () => {
		expect(formatElapsed("", now)).toBe("");
		expect(formatElapsed("not a date", now)).toBe("");
	});
});
