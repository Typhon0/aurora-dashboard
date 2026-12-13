import type { EntityName } from "@hakit/core";
import type { HassEntity } from "home-assistant-js-websocket";

export const ENERGY_CONFIG_STORAGE_KEY = "aurora-energy-config-v1";

export interface EnergyConfig {
	gridPowerEntity?: EntityName;
	gridEnergyEntity?: EntityName;
	solarPowerEntity?: EntityName;
	gasEntity?: EntityName;
	deviceEntities: EntityName[];
	currency: string;
	electricityRate: number;
	gasRate: number;
	monthlyBudget: number;
}

export const DEFAULT_ENERGY_CONFIG: EnergyConfig = {
	deviceEntities: [],
	currency: "€",
	electricityRate: 0.25,
	gasRate: 0.11,
	monthlyBudget: 160,
};

export function isEnergyConfigured(config: EnergyConfig): boolean {
	return Boolean(
		config.gridPowerEntity ||
			config.gridEnergyEntity ||
			config.solarPowerEntity ||
			config.gasEntity ||
			config.deviceEntities.length > 0,
	);
}

export function loadEnergyConfig(
	storage: Pick<Storage, "getItem"> = localStorage,
): EnergyConfig {
	try {
		const raw = storage.getItem(ENERGY_CONFIG_STORAGE_KEY);
		if (!raw) return DEFAULT_ENERGY_CONFIG;
		const parsed = JSON.parse(raw) as Partial<EnergyConfig>;
		const strOrUndef = (v: unknown): EntityName | undefined =>
			typeof v === "string" && v.includes(".") ? (v as EntityName) : undefined;
		const numOrDefault = (v: unknown, fallback: number): number =>
			typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;
		return {
			gridPowerEntity: strOrUndef(parsed.gridPowerEntity),
			gridEnergyEntity: strOrUndef(parsed.gridEnergyEntity),
			solarPowerEntity: strOrUndef(parsed.solarPowerEntity),
			gasEntity: strOrUndef(parsed.gasEntity),
			deviceEntities: Array.isArray(parsed.deviceEntities)
				? parsed.deviceEntities.filter(
						(id): id is EntityName =>
							typeof id === "string" && id.includes("."),
					)
				: [],
			currency:
				typeof parsed.currency === "string" && parsed.currency.trim()
					? parsed.currency.trim()
					: DEFAULT_ENERGY_CONFIG.currency,
			electricityRate: numOrDefault(
				parsed.electricityRate,
				DEFAULT_ENERGY_CONFIG.electricityRate,
			),
			gasRate: numOrDefault(parsed.gasRate, DEFAULT_ENERGY_CONFIG.gasRate),
			monthlyBudget: numOrDefault(
				parsed.monthlyBudget,
				DEFAULT_ENERGY_CONFIG.monthlyBudget,
			),
		};
	} catch {
		return DEFAULT_ENERGY_CONFIG;
	}
}

export function saveEnergyConfig(
	config: EnergyConfig,
	storage: Pick<Storage, "setItem"> = localStorage,
): boolean {
	try {
		storage.setItem(ENERGY_CONFIG_STORAGE_KEY, JSON.stringify(config));
		return true;
	} catch {
		return false;
	}
}

/** Parses a numeric entity state and normalizes kW -> W when `unit` is "kW". */
export function parsePowerWatts(entity: HassEntity | undefined): number | null {
	if (!entity) return null;
	const raw = Number.parseFloat(entity.state);
	if (!Number.isFinite(raw)) return null;
	const unit = String(
		entity.attributes?.unit_of_measurement ?? "",
	).toLowerCase();
	return unit === "kw" ? raw * 1000 : raw;
}

/** Parses a numeric entity state and normalizes Wh -> kWh when `unit` is "Wh". */
export function parseEnergyKwh(entity: HassEntity | undefined): number | null {
	if (!entity) return null;
	const raw = Number.parseFloat(entity.state);
	if (!Number.isFinite(raw)) return null;
	const unit = String(
		entity.attributes?.unit_of_measurement ?? "",
	).toLowerCase();
	return unit === "wh" ? raw / 1000 : raw;
}
