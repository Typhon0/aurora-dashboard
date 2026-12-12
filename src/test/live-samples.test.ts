import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveSampleHistory } from "@/lib/historyUtils";

describe("useLiveSampleHistory", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("keeps at most one sample per interval", () => {
		const { result, rerender } = renderHook(
			({ value }) => useLiveSampleHistory("sensor.power", value),
			{ initialProps: { value: 1 } },
		);
		expect(result.current).toHaveLength(1);

		act(() => vi.advanceTimersByTime(1000));
		rerender({ value: 2 });
		expect(result.current).toHaveLength(1);

		act(() => vi.advanceTimersByTime(4000));
		rerender({ value: 3 });
		expect(result.current).toHaveLength(2);
	});

	it("takes the interval as a parameter", () => {
		const { result, rerender } = renderHook(
			({ value }) => useLiveSampleHistory("sensor.power", value, 20, 1000),
			{ initialProps: { value: 1 } },
		);
		expect(result.current).toHaveLength(1);

		act(() => vi.advanceTimersByTime(1000));
		rerender({ value: 2 });
		expect(result.current).toHaveLength(2);
	});
});
