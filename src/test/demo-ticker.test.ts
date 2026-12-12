import { useHass } from "@hakit/core";
import { renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDemoEntityTicker } from "@/demo/hooks/useDemoEntityTicker";

describe("useDemoEntityTicker", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
		useHass.setState({
			entities: {
				"sensor.demo_temperature": {
					entity_id: "sensor.demo_temperature",
					state: "20.00",
					attributes: {},
					last_changed: "",
					last_updated: "",
					context: { id: "", user_id: null, parent_id: null },
				},
			},
		} as never);
	});
	afterEach(() => vi.useRealTimers());

	it("still ticks after a StrictMode remount", () => {
		renderHook(() => useDemoEntityTicker(), { wrapper: StrictMode });

		vi.advanceTimersByTime(2000);
		expect(
			useHass.getState().entities["sensor.demo_temperature"].state,
		).not.toBe("20.00");
	});
});
