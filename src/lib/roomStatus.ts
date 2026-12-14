/**
 * One line under a room title, composed from the heating schedule and its
 * target. Returns "" when nothing is linked, so the header keeps its height.
 */
const UNUSABLE = new Set(["unknown", "unavailable"]);

export function describeRoomStatus(
	scheduleState: string,
	targetState: string,
	targetUnit?: string,
): string {
	const rawTarget = targetState.trim();
	const target = UNUSABLE.has(rawTarget) ? "" : rawTarget;
	const targetLabel = target ? `Consigne ${target}${targetUnit ?? ""}` : "";

	if (scheduleState === "on") {
		return targetLabel ? `${targetLabel} • planning actif` : "Planning actif";
	}
	if (scheduleState === "off") {
		return targetLabel ? `${targetLabel} • planning éco` : "Planning éco";
	}
	return targetLabel;
}
