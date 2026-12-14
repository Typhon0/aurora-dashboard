import { useCallback, useEffect, useRef, useState } from "react";

interface LongPressOptions {
	onLongPress: () => void;
	onTap?: () => void;
	delayMs?: number;
}

/**
 * Shared press handling: a short tap fires `onTap`, holding past the delay
 * fires `onLongPress` instead. The timer is cleared on unmount, which the two
 * cards that used to duplicate this logic both got wrong.
 */
export function useLongPress({
	onLongPress,
	onTap,
	delayMs = 500,
}: LongPressOptions) {
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const active = useRef(false);
	const [pressed, setPressed] = useState(false);

	const clear = useCallback(() => {
		if (timer.current) {
			clearTimeout(timer.current);
			timer.current = null;
		}
	}, []);

	useEffect(() => clear, [clear]);

	const onPointerDown = useCallback(
		(e: React.PointerEvent) => {
			// A right or middle click only opens the context menu: it must never
			// arm the long press or leave a tap pending.
			if (typeof e.button === "number" && e.button !== 0) return;
			active.current = true;
			setPressed(true);
			clear();
			timer.current = setTimeout(() => {
				timer.current = null;
				setPressed(false);
				onLongPress();
			}, delayMs);
		},
		[clear, delayMs, onLongPress],
	);

	const onPointerUp = useCallback(
		(e: React.PointerEvent) => {
			setPressed(false);
			if (!active.current || (typeof e.button === "number" && e.button !== 0)) {
				active.current = false;
				clear();
				return;
			}
			active.current = false;
			if (timer.current) {
				clear();
				onTap?.();
			}
		},
		[clear, onTap],
	);

	const onPointerLeave = useCallback(() => {
		setPressed(false);
		active.current = false;
		clear();
	}, [clear]);

	return {
		pressed,
		handlers: {
			onPointerDown,
			onPointerUp,
			onPointerLeave,
			onPointerCancel: onPointerLeave,
		},
	};
}
