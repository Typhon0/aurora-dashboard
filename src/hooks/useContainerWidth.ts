import { useLayoutEffect, useRef, useState } from "react";

/** Used when neither the container nor the viewport can be measured (jsdom). */
const FALLBACK_WIDTH = 1200;

function viewportWidth(): number {
	if (typeof window === "undefined") return FALLBACK_WIDTH;
	return window.innerWidth > 0 ? window.innerWidth : FALLBACK_WIDTH;
}

export function useContainerWidth() {
	const containerRef = useRef<HTMLDivElement>(null);
	// Start from the viewport so a phone never paints the 8-column kiosk grid
	// before the container has been measured.
	const [width, setWidth] = useState(viewportWidth);

	// Layout effect: the measurement lands before the first paint.
	useLayoutEffect(() => {
		const element = containerRef.current;
		if (!element) return;

		const measured = element.getBoundingClientRect().width;
		if (measured > 0) setWidth(measured);

		const resizeObserver = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const next = entry.contentRect.width;
				if (next > 0) setWidth(next);
			}
		});

		resizeObserver.observe(element);

		return () => {
			resizeObserver.disconnect();
		};
	}, []);

	return { width, containerRef };
}
