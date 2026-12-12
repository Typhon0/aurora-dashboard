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
}

type TyrePosition = keyof NonNullable<VehicleSnapshot["tyreBar"]>;

const CHARGING_STATES = new Set(["on", "true", "charging"]);

function numericState(entity: HassEntity | undefined): number | undefined {
	if (!entity) return undefined;
	const value = Number.parseFloat(entity.state);
	return Number.isFinite(value) ? value : undefined;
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
 * Builds the car view's numbers from the linked entities. Every field is
 * optional: an entity that is missing or non-numeric leaves the field unset
 * so the view can say "unknown" instead of inventing a value.
 */
export function resolveVehicleSnapshot(
	entities: Record<string, HassEntity>,
	primaryEntityId: EntityName,
	relatedEntityIds?: EntityName[],
): VehicleSnapshot {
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

		if (snapshot.batteryPct === undefined && /battery|soc/.test(lower)) {
			const value = numericState(entity);
			if (value !== undefined) snapshot.batteryPct = value;
			continue;
		}

		if (snapshot.rangeKm === undefined && /range|autonom/.test(lower)) {
			const value = numericState(entity);
			if (value !== undefined) snapshot.rangeKm = value;
			continue;
		}

		if (!snapshot.charging && /charging|charge/.test(lower)) {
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
			!snapshot.preconditioning &&
			lower.startsWith("switch.") &&
			lower.includes("precondition")
		) {
			snapshot.preconditioning = state === "on";
		}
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

export function vehicleEntityIds(entities: HassEntity[]): Set<string> {
	const stems = findVehicleStems(entities);
	if (stems.length === 0) return new Set();
	return new Set(
		entities
			.filter((entity) =>
				stems.some((stem) => entitySlug(entity).includes(stem)),
			)
			.map((entity) => entity.entity_id),
	);
}
