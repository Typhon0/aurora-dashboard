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
	const [pressed, setPressed] = useState(false);

	const clear = useCallback(() => {
		if (timer.current) {
			clearTimeout(timer.current);
			timer.current = null;
		}
	}, []);

	useEffect(() => clear, [clear]);

	const onPointerDown = useCallback(() => {
		setPressed(true);
		clear();
		timer.current = setTimeout(() => {
			timer.current = null;
			setPressed(false);
			onLongPress();
		}, delayMs);
	}, [clear, delayMs, onLongPress]);

	const onPointerUp = useCallback(() => {
		setPressed(false);
		if (timer.current) {
			clear();
			onTap?.();
		}
	}, [clear, onTap]);

	const onPointerLeave = useCallback(() => {
		setPressed(false);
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
