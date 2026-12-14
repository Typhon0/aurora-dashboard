import type { EntityName } from "@hakit/core";
import type { HassEntity } from "home-assistant-js-websocket";

export interface VehicleSnapshot {
	batteryPct?: number;
	rangeKm?: number;
	charging: boolean;
	locked?: boolean;
	interiorTempC?: number;
	preconditioning: boolean;
	odometerKm?: number;
	tyreBar?: { fl?: number; fr?: number; rl?: number; rr?: number };
	lockEntityId?: EntityName;
	climateEntityId?: EntityName;
}

type TyrePosition = keyof NonNullable<VehicleSnapshot["tyreBar"]>;

const CHARGING_STATES = new Set(["on", "true", "charging", "1"]);

function numericValue(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
}

function numericState(entity: HassEntity | undefined): number | undefined {
	if (!entity) return undefined;
	return numericValue(entity.state);
}

/**
 * The vehicle name: the first two `_` tokens of the object id, e.g. "car" for
 * `lock.car` and "demo_car" for `lock.demo_car`. One token is too broad: it
 * would pull every `sensor.demo_*` entity of the house into the car.
 */
function vehicleStem(entityId: string): string | undefined {
	const dot = entityId.indexOf(".");
	if (dot < 0) return undefined;
	const objectId = entityId.slice(dot + 1);
	const stem = objectId.split("_").slice(0, 2).join("_");
	return stem.length >= 2 ? stem.toLowerCase() : undefined;
}

function candidateIds(
	entities: Record<string, HassEntity>,
	primaryEntityId: EntityName,
	relatedEntityIds: EntityName[] | undefined,
): string[] {
	const ids = new Set<string>([primaryEntityId, ...(relatedEntityIds ?? [])]);
	if (!relatedEntityIds || relatedEntityIds.length === 0) {
		const stem = vehicleStem(primaryEntityId);
		if (stem) {
			// `car_` matches sensor.car_battery but not sensor.carbon_dioxide.
			const prefix = `${stem}_`;
			for (const id of Object.keys(entities)) {
				if (id.toLowerCase().includes(prefix)) ids.add(id);
			}
		}
	}
	return [...ids];
}

function tyrePosition(entityId: string): TyrePosition | undefined {
	const id = entityId.toLowerCase();
	if (!/tyre|tire/.test(id)) return undefined;
	const has = (a: string, b: string) => id.includes(a) && id.includes(b);
	if (has("front", "left") || /(?:^|[_.])fl(?:[_.]|$)/.test(id)) return "fl";
	if (has("front", "right") || /(?:^|[_.])fr(?:[_.]|$)/.test(id)) return "fr";
	if (has("rear", "left") || /(?:^|[_.])rl(?:[_.]|$)/.test(id)) return "rl";
	if (has("rear", "right") || /(?:^|[_.])rr(?:[_.]|$)/.test(id)) return "rr";
	return undefined;
}

/**
 * Returns a deterministic primitive signature of all entities relevant to a
 * vehicle so Zustand selectors avoid re-rendering on unrelated HA updates.
 */
export function getVehicleSignature(
	entities: Record<string, HassEntity> | undefined,
	primaryEntityId: EntityName,
	relatedEntityIds?: EntityName[],
): string {
	if (!entities) return "";
	const ids = candidateIds(entities, primaryEntityId, relatedEntityIds);
	const primaryAttrs = entities[primaryEntityId]?.attributes as
		| Record<string, unknown>
		| undefined;
	const attrSig = primaryAttrs
		? [
				primaryAttrs.friendly_name,
				primaryAttrs.lock,
				primaryAttrs.doorLockStatusOverall,
				primaryAttrs.soc,
				primaryAttrs.battery_level,
				primaryAttrs.rangeElectric,
				primaryAttrs.range,
				primaryAttrs.odometer,
				primaryAttrs.chargingstatus,
				primaryAttrs.precondActive,
				primaryAttrs.tirepressureFrontLeft,
				primaryAttrs.tirepressureFrontRight,
				primaryAttrs.tirepressureRearLeft,
				primaryAttrs.tirepressureRearRight,
			]
				.map((v) => String(v ?? ""))
				.join(",")
		: "";
	return `${ids.map((id) => `${id}:${String(entities[id]?.state ?? "")}`).join("|")}#${attrSig}`;
}

/**
 * Builds the car view's numbers from the linked entities. Every field is
 * optional: an entity that is missing or non-numeric leaves the field unset
 * so the view can say "unknown" instead of inventing a value.
 */
export function resolveVehicleSnapshot(
	entities: Record<string, HassEntity>,
	primaryEntityId: EntityName,
	relatedEntityIds?: EntityName[],
): VehicleSnapshot {
	const primaryAttrs = (entities[primaryEntityId]?.attributes ?? {}) as Record<
		string,
		unknown
	>;
	const snapshot: VehicleSnapshot = {
		charging: false,
		preconditioning: false,
	};

	for (const id of candidateIds(entities, primaryEntityId, relatedEntityIds)) {
		const entity = entities[id];
		if (!entity) continue;
		const lower = id.toLowerCase();
		const state = String(entity.state ?? "").toLowerCase();

		if (!snapshot.lockEntityId && lower.startsWith("lock.")) {
			snapshot.lockEntityId = id as EntityName;
			snapshot.locked = state === "locked";
			continue;
		}

		if (
			snapshot.batteryPct === undefined &&
			/battery|batterie|soc/.test(lower)
		) {
			const value = numericState(entity);
			if (value !== undefined) snapshot.batteryPct = value;
			continue;
		}

		if (snapshot.rangeKm === undefined && /range|autonom/.test(lower)) {
			const value = numericState(entity);
			if (value !== undefined) snapshot.rangeKm = value;
			continue;
		}

		// A session bill or a kWh total also says "charge": it is a cost, not a
		// state, so it must never switch the tile to "En charge".
		if (
			!snapshot.charging &&
			/charging|charge|recharge/.test(lower) &&
			!/cout|cost|kwh|eur|price|prix/.test(lower)
		) {
			snapshot.charging = CHARGING_STATES.has(state);
			continue;
		}

		if (snapshot.interiorTempC === undefined && /interior|cabin/.test(lower)) {
			const value = numericState(entity);
			if (value !== undefined) snapshot.interiorTempC = value;
			continue;
		}

		if (snapshot.odometerKm === undefined && /odometer|mileage/.test(lower)) {
			const value = numericState(entity);
			if (value !== undefined) snapshot.odometerKm = value;
			continue;
		}

		const tyre = tyrePosition(lower);
		if (tyre) {
			const value = numericState(entity);
			if (value !== undefined) {
				snapshot.tyreBar = { ...snapshot.tyreBar, [tyre]: value };
			}
			continue;
		}

		if (
			!snapshot.climateEntityId &&
			(lower.startsWith("climate.") ||
				(lower.startsWith("switch.") && /precond|climate|hvac|ac/.test(lower)))
		) {
			snapshot.climateEntityId = id as EntityName;
			snapshot.preconditioning = ["on", "heat", "cool", "auto"].includes(state);
		}
	}

	if (!snapshot.lockEntityId) {
		const fallbackLock =
			typeof primaryAttrs.lock === "string"
				? primaryAttrs.lock.toLowerCase()
				: primaryAttrs.doorLockStatusOverall === 2
					? "locked"
					: undefined;
		if (fallbackLock) {
			snapshot.locked = fallbackLock === "locked";
		}
	}

	if (snapshot.batteryPct === undefined) {
		const val = numericValue(primaryAttrs.soc ?? primaryAttrs.battery_level);
		if (val !== undefined) snapshot.batteryPct = val;
	}
	if (snapshot.rangeKm === undefined) {
		const val = numericValue(primaryAttrs.rangeElectric ?? primaryAttrs.range);
		if (val !== undefined) snapshot.rangeKm = val;
	}
	if (snapshot.odometerKm === undefined) {
		const val = numericValue(primaryAttrs.odometer);
		if (val !== undefined) snapshot.odometerKm = val;
	}
	if (!snapshot.charging && primaryAttrs.chargingstatus === 1) {
		snapshot.charging = true;
	}
	if (!snapshot.preconditioning && primaryAttrs.precondActive) {
		snapshot.preconditioning = true;
	}

	const fl = numericValue(primaryAttrs.tirepressureFrontLeft);
	const fr = numericValue(primaryAttrs.tirepressureFrontRight);
	const rl = numericValue(primaryAttrs.tirepressureRearLeft);
	const rr = numericValue(primaryAttrs.tirepressureRearRight);
	if (
		!snapshot.tyreBar &&
		(fl !== undefined ||
			fr !== undefined ||
			rl !== undefined ||
			rr !== undefined)
	) {
		snapshot.tyreBar = { fl, fr, rl, rr };
	}

	return snapshot;
}

const entityDomain = (entity: HassEntity) =>
	entity.entity_id.split(".")[0] ?? "";

const entitySlug = (entity: HassEntity) => entity.entity_id.split(".")[1] ?? "";

/**
 * A vehicle is the only device that exposes a lock, a cover and a climate
 * entity under one slug. The car card groups those parts, so the room sections
 * must not repeat them as unrelated tiles.
 */
export function findVehicleStems(entities: HassEntity[]): string[] {
	const stems: string[] = [];
	for (const lock of entities) {
		if (entityDomain(lock) !== "lock") continue;
		const slug = entitySlug(lock);
		if (!slug.endsWith("_lock")) continue;
		const stem = slug.slice(0, -"_lock".length);
		if (!stem) continue;
		const shares = (domain: string) =>
			entities.some(
				(entity) =>
					entityDomain(entity) === domain && entitySlug(entity).includes(stem),
			);
		if (shares("cover") && shares("climate")) stems.push(stem);
	}
	return stems;
}

const normalizeSlug = (value: string): string =>
	value
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");

const slugTokens = (value: string): string[] =>
	normalizeSlug(value)
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

/**
 * Words every vehicle slug carries, so they never identify one car. A car named
 * `car` or `voiture` is recognised by its own stem only, never by a house
 * sensor that happens to mention "voiture".
 */
const GENERIC_VEHICLE_TOKENS = new Set([
	"car",
	"cars",
	"auto",
	"voiture",
	"voitures",
	"vehicule",
	"vehicle",
	"ve",
	"ev",
	"model",
	"modele",
]);

/** Readings a car owns, as opposed to the bills and rooms that mention it. */
const VEHICLE_READING_TOKENS = new Set([
	"battery",
	"batterie",
	"soc",
	"range",
	"autonomie",
	"autonomy",
	"charge",
	"charging",
	"recharge",
	"charger",
	"plug",
	"cable",
	"odometer",
	"mileage",
	"km",
	"lock",
	"locked",
	"verrou",
	"verrouillage",
	"tyre",
	"tire",
	"pneu",
	"precond",
	"preconditioning",
	"climate",
	"climatisation",
	"temperature",
	"inside",
	"interior",
]);

/** The words of a stem that name one car, without its generic vehicle nouns. */
function stemAliases(stem: string): string[] {
	return slugTokens(stem).filter(
		(token) =>
			token.length >= 3 &&
			!/^\d+$/.test(token) &&
			!GENERIC_VEHICLE_TOKENS.has(token),
	);
}

/**
 * The vehicle an entity belongs to. A car's modules share its stem, but a
 * `VE` integration often names its readings after the car instead
 * (`sensor.ve_autonomie_tesla`): a reading that carries one of the car's own
 * words links to it, while a bill that only mentions the brand keeps its card.
 */
export function vehicleStemOf(
	entityId: string,
	stems: readonly string[],
): string | undefined {
	if (stems.length === 0) return undefined;
	const dot = entityId.indexOf(".");
	const slug = normalizeSlug(dot < 0 ? entityId : entityId.slice(dot + 1));
	const owned = stems
		.filter((stem) => {
			const normalized = normalizeSlug(stem);
			return slug === normalized || slug.startsWith(`${normalized}_`);
		})
		.sort((a, b) => b.length - a.length || a.localeCompare(b));
	if (owned.length > 0) return owned[0];

	const tokens = new Set(slugTokens(slug));
	if (![...tokens].some((token) => VEHICLE_READING_TOKENS.has(token))) {
		return undefined;
	}
	return stems
		.filter((stem) => stemAliases(stem).some((alias) => tokens.has(alias)))
		.sort((a, b) => b.length - a.length || a.localeCompare(b))[0];
}

export function vehicleEntityIds(entities: HassEntity[]): Set<string> {
	const stems = findVehicleStems(entities);
	if (stems.length === 0) return new Set();
	return new Set(
		entities
			.filter((entity) => vehicleStemOf(entity.entity_id, stems) !== undefined)
			.map((entity) => entity.entity_id),
	);
}
