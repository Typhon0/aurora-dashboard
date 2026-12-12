export interface LabelEntity {
	entity_id: string;
	state: string;
	attributes: Record<string, unknown>;
}

const CLOSED_CLASSES = new Set([
	"door",
	"window",
	"garage_door",
	"moisture",
	"opening",
]);

const DETECTED_CLASSES = new Set(["motion", "smoke", "occupancy", "problem"]);

const domain = (entityId: string) => entityId.split(".")[0] ?? "";

/**
 * One vocabulary for every tile and chip. Raw integration states (`unavailable`,
 * `scening`, `not_home`) never reach a wall.
 */
export function labelFor(entity: LabelEntity): string {
	const { state } = entity;
	if (state === "unavailable") return "Offline";
	if (state === "unknown" || state === "") return "—";

	const entityDomain = domain(entity.entity_id);
	const deviceClass = String(entity.attributes.device_class ?? "");

	if (entityDomain === "script") return state === "on" ? "Running" : "Run";
	if (entityDomain === "scene") return "Activate";
	if (entityDomain === "timer") return state === "active" ? "Running" : "Idle";
	if (entityDomain === "person") return state === "home" ? "Home" : "Away";

	if (CLOSED_CLASSES.has(deviceClass))
		return state === "on" ? "Open" : "Closed";
	if (DETECTED_CLASSES.has(deviceClass)) {
		return state === "on" ? "Detected" : "Clear";
	}

	if (state === "on") return "On";
	if (state === "off") return "Off";
	if (state === "playing") return "Playing";
	if (state === "paused") return "Paused";
	if (state === "idle") return "Idle";
	if (state === "open") return "Open";
	if (state === "closed") return "Closed";
	if (state === "locked") return "Locked";
	if (state === "unlocked") return "Unlocked";
	return state;
}
