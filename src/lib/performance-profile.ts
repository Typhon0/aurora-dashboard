// Performance profile for low-power kiosk hardware (RK3566 / Mali-G52).
//
// The dashboard leans on `backdrop-filter` for its glass look, which forces the
// compositor to re-blur the backdrop of every layer, every frame. On a 1080p
// panel driven by a Mali-G52 that alone eats the frame budget during popup
// transitions. "Performance mode" removes every backdrop filter and swaps the
// blurred glass for a semi-opaque dark glass with a 1px bright border and a
// specular inset highlight: same Apple Pro Glass read, zero per-frame blur.
//
// Resolution order:
//   1. `?perf=1` / `?perf=0` URL override (also persisted)
//   2. stored preference (localStorage)
//   3. automatic detection

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "aurora-perf-mode";

type StoredProfile = "on" | "off";

const listeners = new Set<() => void>();
let currentMode = false;

function readStored(): StoredProfile | null {
	if (typeof localStorage === "undefined") return null;
	try {
		const value = localStorage.getItem(STORAGE_KEY);
		return value === "on" || value === "off" ? value : null;
	} catch {
		return null;
	}
}

function writeStored(value: StoredProfile) {
	try {
		localStorage.setItem(STORAGE_KEY, value);
	} catch {
		// Private mode / storage disabled: the session still works, we just
		// re-detect on the next load.
	}
}

function readUrlOverride(): StoredProfile | null {
	if (typeof window === "undefined") return null;
	const param = new URLSearchParams(window.location.search).get("perf");
	if (param === "1" || param === "0") return param === "1" ? "on" : "off";
	return null;
}

/**
 * Targets the kiosk class of device: 4 high-efficiency cores and little RAM.
 * Deliberately conservative — a modern laptop reports 8+ cores and 8GB, so it
 * keeps the blurred glass unless the user asks otherwise.
 */
export function detectPerformanceProfile(): boolean {
	if (typeof navigator === "undefined") return false;
	const cores = navigator.hardwareConcurrency ?? 8;
	const memory =
		(navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
	return cores <= 4 || memory <= 4;
}

export function isPerformanceMode(): boolean {
	return currentMode;
}

function apply(enabled: boolean) {
	currentMode = enabled;
	if (typeof document !== "undefined") {
		document.documentElement.dataset.perf = enabled ? "on" : "off";
	}
}

/**
 * Applies the resolved profile before the first paint so the layout never
 * flashes blurred glass. Call once, before `createRoot().render()`.
 */
export function initPerformanceProfile(): boolean {
	const override = readUrlOverride();
	if (override) writeStored(override);

	const stored = override ?? readStored();
	const enabled = stored ? stored === "on" : detectPerformanceProfile();
	apply(enabled);
	return enabled;
}

export function setPerformanceMode(enabled: boolean) {
	apply(enabled);
	writeStored(enabled ? "on" : "off");
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function usePerformanceMode() {
	const enabled = useSyncExternalStore(
		subscribe,
		() => currentMode,
		() => false,
	);
	return { enabled, setEnabled: setPerformanceMode };
}
