/** Appliance families whose door and probe belong on one tile. */
const APPLIANCE_TOKENS = [
	"refrigerateur",
	"refrigerator",
	"frigo",
	"fridge",
	"congelateur",
	"congel",
	"freezer",
];

/** Slug hints that identify the temperature side of a pair. */
const TEMPERATURE_TOKENS = ["temp", "temperature", "thermo"];

const entityDomain = (entityId: string) => entityId.split(".")[0] ?? "";

const slugTokens = (entityId: string): string[] =>
	(entityId.split(".")[1] ?? "")
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

const stemOf = (entityId: string): string | null => {
	const tokens = slugTokens(entityId);
	return APPLIANCE_TOKENS.find((token) => tokens.includes(token)) ?? null;
};

const readsTemperature = (entityId: string) =>
	entityDomain(entityId) === "sensor" &&
	slugTokens(entityId).some((token) => TEMPERATURE_TOKENS.includes(token));

/**
 * Maps an appliance's door/opening binary sensor to the probe that measures it,
 * so the tile can show `7°C` as a pill instead of a second tile. Only entity ids
 * are available at this level, so the pair is read from the shared appliance
 * stem (`refrigerateur`, `fridge`, `congel`…) rather than from device classes.
 */
export function resolveTemperaturePairs(
	entityIds: readonly string[],
): Map<string, string> {
	const groups = new Map<string, string[]>();
	for (const entityId of entityIds) {
		const stem = stemOf(entityId);
		if (!stem) continue;
		const group = groups.get(stem) ?? [];
		group.push(entityId);
		groups.set(stem, group);
	}

	const pairs = new Map<string, string>();
	for (const group of groups.values()) {
		const source = group
			.filter((entityId) => readsTemperature(entityId))
			.sort()[0];
		if (!source) continue;
		for (const target of group
			.filter((entityId) => entityDomain(entityId) === "binary_sensor")
			.sort()) {
			pairs.set(target, source);
		}
	}
	return pairs;
}
