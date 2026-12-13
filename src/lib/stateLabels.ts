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

/** HVAC modes are states too, and `heat` reads no better than `unavailable`. */
const HVAC_MODES: Record<string, string> = {
	heat: "Chauffage",
	cool: "Clim",
	heat_cool: "Auto",
	auto: "Auto",
	dry: "Déshumidifier",
	fan_only: "Ventilation",
	off: "Éteint",
};

const domain = (entityId: string) => entityId.split(".")[0] ?? "";

/**
 * One vocabulary for every tile and chip, in French. Raw integration states
 * (`unavailable`, `scening`, `not_home`) never reach a wall.
 */
export function labelFor(entity: LabelEntity): string {
	const { state } = entity;
	if (state === "unavailable") return "Hors ligne";
	if (state === "unknown" || state === "") return "—";

	const entityDomain = domain(entity.entity_id);
	const deviceClass = String(entity.attributes.device_class ?? "");

	if (entityDomain === "script") return state === "on" ? "En cours" : "Lancer";
	if (entityDomain === "scene") return "Activer";
	if (entityDomain === "timer")
		return state === "active" || state === "paused" ? "En cours" : "Inactif";
	if (entityDomain === "person") return state === "home" ? "Présent" : "Absent";
	if (entityDomain === "climate" || entityDomain === "water_heater") {
		const mode = HVAC_MODES[state];
		if (mode) return mode;
	}

	if (CLOSED_CLASSES.has(deviceClass))
		return state === "on" ? "Ouvert" : "Fermé";
	if (DETECTED_CLASSES.has(deviceClass)) {
		return state === "on" ? "Détecté" : "Rien";
	}

	if (state === "on") return "Allumé";
	if (state === "off") return "Éteint";
	if (state === "playing") return "Lecture";
	if (state === "paused") return "En pause";
	if (state === "idle") return "En veille";
	if (state === "standby") return "En veille";
	if (state === "open") return "Ouvert";
	if (state === "closed") return "Fermé";
	if (state === "locked") return "Verrouillé";
	if (state === "unlocked") return "Déverrouillé";
	return state;
}
