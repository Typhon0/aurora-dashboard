// Minimal shape we need from a Home Assistant entity.
export interface HAEntityLike {
	entity_id: string;
	state: string;
	attributes: Record<string, unknown>;
}

export interface LightCapabilities {
	hasBrightness: boolean;
	hasColor: boolean;
	hasColorTemp: boolean;
	hasEffects: boolean;
	minKelvin?: number;
	maxKelvin?: number;
	effects?: string[];
}

interface LightAttributeShape {
	supported_color_modes?: string[];
	brightness?: number;
	min_color_temp_kelvin?: number;
	max_color_temp_kelvin?: number;
	min_mireds?: number;
	max_mireds?: number;
	effect_list?: string[];
	[key: string]: unknown;
}

export function getLightCapabilities(
	entity: HAEntityLike | undefined,
): LightCapabilities {
	if (!entity) {
		return {
			hasBrightness: false,
			hasColor: false,
			hasColorTemp: false,
			hasEffects: false,
		};
	}
	const attrs = entity.attributes as LightAttributeShape;
	const modes = Array.isArray(attrs.supported_color_modes)
		? attrs.supported_color_modes
		: [];
	const hasBrightness = typeof attrs.brightness === "number";
	const hasColor = modes.some((m) =>
		["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m),
	);
	const hasColorTemp = modes.includes("color_temp");
	const minKelvin =
		typeof attrs.min_color_temp_kelvin === "number"
			? attrs.min_color_temp_kelvin
			: typeof attrs.max_mireds === "number"
				? Math.round(1_000_000 / attrs.max_mireds)
				: undefined;
	const maxKelvin =
		typeof attrs.max_color_temp_kelvin === "number"
			? attrs.max_color_temp_kelvin
			: typeof attrs.min_mireds === "number"
				? Math.round(1_000_000 / attrs.min_mireds)
				: undefined;
	const effects = Array.isArray(attrs.effect_list)
		? attrs.effect_list
		: undefined;
	const hasEffects = (effects?.length ?? 0) > 0;
	return {
		hasBrightness,
		hasColor,
		hasColorTemp,
		hasEffects,
		minKelvin,
		maxKelvin,
		effects,
	};
}
