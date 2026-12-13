import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useContainerWidth } from "@/hooks/useContainerWidth";

function Probe() {
	const { width, containerRef } = useContainerWidth();
	return <div ref={containerRef} data-testid="probe" data-width={width} />;
}

function stubRectWidth(width: number) {
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
		width,
		height: 0,
		top: 0,
		left: 0,
		right: width,
		bottom: 0,
		x: 0,
		y: 0,
		toJSON: () => ({}),
	} as DOMRect);
}

function stubViewportWidth(width: number) {
	Object.defineProperty(window, "innerWidth", {
		value: width,
		configurable: true,
		writable: true,
	});
}

afterEach(() => {
	vi.restoreAllMocks();
	stubViewportWidth(1024);
});

describe("useContainerWidth", () => {
	it("measures the container on mount instead of waiting for the observer", () => {
		stubRectWidth(390);
		render(<Probe />);
		expect(screen.getByTestId("probe")).toHaveAttribute("data-width", "390");
	});

	it("falls back to the viewport width before the container has geometry", () => {
		stubRectWidth(0);
		stubViewportWidth(820);
		render(<Probe />);
		expect(screen.getByTestId("probe")).toHaveAttribute("data-width", "820");
	});
});
