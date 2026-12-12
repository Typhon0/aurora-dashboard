const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * Compact "since" badge: `19h` under a day, `3j` beyond. Empty when the
 * timestamp is missing or unusable, so a tile can omit the badge entirely.
 */
export function formatElapsed(fromIso: string, now: number): string {
	if (!fromIso) return "";
	const from = new Date(fromIso).getTime();
	if (!Number.isFinite(from)) return "";
	const diff = now - from;
	if (diff < HOUR) return `${Math.max(0, Math.round(diff / 60_000))}m`;
	if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
	return `${Math.floor(diff / DAY)}j`;
}
