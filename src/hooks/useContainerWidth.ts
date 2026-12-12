import { useEffect, useRef, useState } from "react";

export function useContainerWidth() {
	const containerRef = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(1200);

	useEffect(() => {
		if (!containerRef.current) return;

		const resizeObserver = new ResizeObserver((entries) => {
			for (const entry of entries) {
				setWidth(entry.contentRect.width);
			}
		});

		resizeObserver.observe(containerRef.current);

		return () => {
			resizeObserver.disconnect();
		};
	}, []);

	return { width, containerRef };
}
