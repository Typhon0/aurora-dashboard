import {
	Activity,
	Armchair,
	Baby,
	Bath,
	Battery,
	Bed,
	Bell,
	Bike,
	Bird,
	Blinds,
	BookOpen,
	Bot,
	Bug,
	Calendar,
	Camera,
	Car,
	Cat,
	Clock,
	CloudSun,
	Coffee,
	CookingPot,
	createLucideIcon,
	Dog,
	DoorClosed,
	DoorOpen,
	Droplets,
	Dumbbell,
	Fan,
	Film,
	Fish,
	Flame,
	Flower2,
	Gamepad2,
	Hammer,
	Headphones,
	Hourglass,
	House,
	KeyRound,
	Lamp,
	Laptop,
	Lightbulb,
	Lock,
	type LucideIcon,
	Mic,
	Microwave,
	Moon,
	Music,
	Palette,
	Play,
	Plug,
	Power,
	Printer,
	Refrigerator,
	Router,
	Shield,
	Shirt,
	SlidersHorizontal,
	Smartphone,
	Snowflake,
	Sofa,
	Speaker,
	Sun,
	Thermometer,
	Toilet,
	Trash2,
	Trees,
	Tv,
	Users,
	Utensils,
	Warehouse,
	WashingMachine,
	Waves,
	Wifi,
	Wrench,
	Zap,
} from "lucide-react";

/*
 * Brand marks and appliance glyphs Lucide has no equivalent for. Built through
 * `createLucideIcon`, they keep the same `LucideIcon` contract as the rest of
 * the set: `size`, `className`, `currentColor`, `aria-hidden`, and no animation.
 */
export const AppleTvIcon = createLucideIcon("apple-tv", [
	[
		"path",
		{
			d: "M12 8.6c-1-1.1-2.6-1.4-3.7-.5-1.5 1.1-1.2 3.5.2 5.6.9 1.3 1.9 2.5 2.8 2.5.5 0 .7-.2.7-.2s.2.2.7.2c.9 0 1.9-1.2 2.8-2.5 1.4-2.1 1.7-4.5.2-5.6-1.1-.9-2.7-.6-3.7.5Z",
		},
	],
	["path", { d: "M12 8.6V6.9c0-.9.6-1.7 1.5-2" }],
]);

export const SpotifyIcon = createLucideIcon("spotify", [
	["circle", { cx: "12", cy: "12", r: "9" }],
	["path", { d: "M7.6 9.6c3-1 6.4-.6 8.8.9" }],
	["path", { d: "M8.3 12.6c2.4-.8 5.1-.4 7.2.8" }],
	["path", { d: "M9.1 15.4c1.9-.6 4-.3 5.6.7" }],
]);

export const TeslaIcon = createLucideIcon("tesla", [
	["path", { d: "M4 5.5c2.5-1.2 5.2-1.8 8-1.8s5.5.6 8 1.8" }],
	["path", { d: "M9 7.6h6" }],
	["path", { d: "M12 7.6v13" }],
]);

/** The HomePod Siri waveform, read as four dots at wall distance. */
export const HomePodIcon = createLucideIcon("home-pod", [
	[
		"circle",
		{ cx: "6", cy: "12", r: "1.35", fill: "currentColor", stroke: "none" },
	],
	[
		"circle",
		{ cx: "10", cy: "12", r: "1.35", fill: "currentColor", stroke: "none" },
	],
	[
		"circle",
		{ cx: "14", cy: "12", r: "1.35", fill: "currentColor", stroke: "none" },
	],
	[
		"circle",
		{ cx: "18", cy: "12", r: "1.35", fill: "currentColor", stroke: "none" },
	],
]);

export const RadiatorIcon = createLucideIcon("radiator", [
	["path", { d: "M4 5v14" }],
	["path", { d: "M9 5v14" }],
	["path", { d: "M15 5v14" }],
	["path", { d: "M20 5v14" }],
	["path", { d: "M4 10h16" }],
	["path", { d: "M2 19h20" }],
]);

/** Domain → icon. The single source used by every card and tile. */
const DOMAIN_ICONS: Record<string, LucideIcon> = {
	light: Lightbulb,
	switch: Power,
	input_boolean: Power,
	climate: Thermometer,
	media_player: Tv,
	cover: Blinds,
	fan: Fan,
	vacuum: Bot,
	person: Users,
	water_heater: Droplets,
	lock: Lock,
	scene: Palette,
	timer: Hourglass,
	number: SlidersHorizontal,
	select: SlidersHorizontal,
	script: Play,
	camera: Camera,
	weather: CloudSun,
	calendar: Calendar,
	alarm_control_panel: Shield,
};

/** Device class overrides, for domains whose icon depends on what they read. */
const CLASS_ICONS: Record<string, LucideIcon> = {
	temperature: Thermometer,
	humidity: Droplets,
	moisture: Droplets,
	power: Zap,
	energy: Zap,
	co2: Activity,
	pm25: Activity,
	door: DoorOpen,
	window: DoorOpen,
	garage_door: DoorOpen,
	smoke: Flame,
	motion: Activity,
	occupancy: Activity,
};

interface IconRule {
	/** Every one of these tokens must appear in the icon name. */
	all?: string[];
	/** Any one of these tokens is enough. */
	any?: string[];
	icon: LucideIcon;
}

/**
 * Home Assistant lets every entity carry its own icon (`attributes.icon`, e.g.
 * `mdi:sofa-outline`). Rather than ship an iconify runtime, the name is read as
 * whole tokens and the first matching rule picks the closest Lucide glyph.
 * Matching on tokens keeps `carbon-monoxide` out of the car rule, and the rule
 * order lets `door-closed` sit in front of the wider `door` rule.
 */
const ICON_RULES: IconRule[] = [
	// Covers and access.
	{ all: ["door", "closed"], icon: DoorClosed },
	{ all: ["door", "open"], icon: DoorOpen },
	{ any: ["garage", "gate", "fence", "awning"], icon: Warehouse },
	{
		any: ["blinds", "curtain", "curtains", "shutter", "shutters", "window"],
		icon: Blinds,
	},
	{ any: ["door"], icon: DoorOpen },
	// Lighting.
	{ any: ["lamp", "lantern", "sconce"], icon: Lamp },
	{
		any: ["lightbulb", "light", "led", "strip", "spotlight", "chandelier"],
		icon: Lightbulb,
	},
	// Climate.
	{
		any: ["droplet", "drop", "leak", "moisture", "rain", "water", "boiler"],
		icon: Droplets,
	},
	{ any: ["fire", "flame", "fireplace", "heater", "heating"], icon: Flame },
	{
		any: ["snowflake", "snow", "frost", "freeze", "ac", "conditioner"],
		icon: Snowflake,
	},
	{ any: ["radiator", "radiateur"], icon: RadiatorIcon },
	{
		any: ["thermometer", "thermostat", "temperature"],
		icon: Thermometer,
	},
	{ any: ["fan", "vent", "ventilation", "purifier"], icon: Fan },
	{ any: ["pool", "swim", "spa", "waves"], icon: Waves },
	// Kitchen and laundry.
	{ any: ["fridge", "refrigerator", "freezer"], icon: Refrigerator },
	{ any: ["microwave"], icon: Microwave },
	{
		any: ["oven", "stove", "hob", "cooker", "pot", "pan", "cook"],
		icon: CookingPot,
	},
	{
		any: ["wash", "washing", "washer", "laundry", "dishwasher", "dryer"],
		icon: WashingMachine,
	},
	{ any: ["coffee", "espresso", "kettle", "teapot", "mug"], icon: Coffee },
	{
		any: ["utensils", "fork", "knife", "dining", "restaurant"],
		icon: Utensils,
	},
	{ any: ["bath", "bathtub", "shower"], icon: Bath },
	{ any: ["toilet", "wc"], icon: Toilet },
	// Furniture and rooms.
	{ any: ["sofa", "couch", "seat"], icon: Sofa },
	{ any: ["armchair", "chair", "stool"], icon: Armchair },
	{ any: ["bed", "mattress", "nursery"], icon: Bed },
	{ any: ["wardrobe", "closet", "hanger", "shirt", "clothes"], icon: Shirt },
	{ any: ["baby", "crib"], icon: Baby },
	// Media.
	{ any: ["appletv"], icon: AppleTvIcon },
	{ all: ["apple", "tv"], icon: AppleTvIcon },
	{ any: ["homepod"], icon: HomePodIcon },
	{ all: ["home", "pod"], icon: HomePodIcon },
	{ any: ["spotify"], icon: SpotifyIcon },
	{
		any: [
			"tv",
			"television",
			"screen",
			"display",
			"monitor",
			"projector",
			"cast",
		],
		icon: Tv,
	},
	{
		any: ["speaker", "audio", "amplifier", "receiver", "soundbar"],
		icon: Speaker,
	},
	{ any: ["headphone", "headphones", "earbuds"], icon: Headphones },
	{ any: ["music", "radio", "playlist", "song", "album"], icon: Music },
	{ any: ["microphone", "mic"], icon: Mic },
	{ any: ["film", "movie", "cinema"], icon: Film },
	// Computing and network.
	{ any: ["laptop", "computer", "pc", "desktop", "server"], icon: Laptop },
	{
		any: ["phone", "smartphone", "iphone", "android", "mobile"],
		icon: Smartphone,
	},
	{ any: ["printer"], icon: Printer },
	{ any: ["router", "network", "ethernet"], icon: Router },
	{ any: ["wifi", "wireless", "signal"], icon: Wifi },
	{ any: ["camera", "cctv", "webcam"], icon: Camera },
	// Security.
	{ any: ["hourglass", "timer", "countdown"], icon: Hourglass },
	{ any: ["clock", "alarm"], icon: Clock },
	{ any: ["shield", "security", "siren", "guard"], icon: Shield },
	{ any: ["lock"], icon: Lock },
	{ any: ["key"], icon: KeyRound },
	{ any: ["bell", "doorbell", "notification"], icon: Bell },
	// Presence, vehicles and energy.
	{
		any: ["account", "person", "human", "face", "user", "profile"],
		icon: Users,
	},
	{ any: ["tesla"], icon: TeslaIcon },
	{ any: ["car", "vehicle", "auto"], icon: Car },
	{ any: ["bike", "bicycle", "scooter", "motorbike"], icon: Bike },
	{ any: ["house", "home", "building", "apartment", "office"], icon: House },
	{ any: ["battery"], icon: Battery },
	{ any: ["plug", "socket", "outlet"], icon: Plug },
	{
		any: ["power", "energy", "electric", "lightning", "consumption", "meter"],
		icon: Zap,
	},
	{ any: ["solar", "sun"], icon: Sun },
	{ any: ["moon", "night"], icon: Moon },
	{ any: ["cloud", "weather"], icon: CloudSun },
	{ any: ["calendar", "event", "schedule", "agenda"], icon: Calendar },
	{ any: ["trash", "bin", "garbage", "recycle"], icon: Trash2 },
	// Tools, hobbies and everything else worth a tile.
	{ any: ["wrench", "tool", "screwdriver"], icon: Wrench },
	{ any: ["hammer"], icon: Hammer },
	{
		any: ["gamepad", "console", "playstation", "xbox", "controller"],
		icon: Gamepad2,
	},
	{ any: ["dumbbell", "gym", "fitness", "workout", "weight"], icon: Dumbbell },
	{ any: ["book", "library", "reading"], icon: BookOpen },
	{ any: ["flower", "blossom", "tulip"], icon: Flower2 },
	{ any: ["tree", "garden", "plant", "leaf", "herb"], icon: Trees },
	{ any: ["dog", "paw", "pet"], icon: Dog },
	{ any: ["cat"], icon: Cat },
	{ any: ["bird", "chicken"], icon: Bird },
	{ any: ["fish", "aquarium"], icon: Fish },
	{ any: ["bug", "insect"], icon: Bug },
	{ any: ["vacuum", "robot"], icon: Bot },
];

/** The Lucide icon for a Home Assistant icon name, or null when unknown. */
export function iconFromAttribute(value: unknown): LucideIcon | null {
	if (typeof value !== "string") return null;
	const name = value.slice(value.lastIndexOf(":") + 1).toLowerCase();
	const tokens = name.split(/[^a-z0-9]+/).filter(Boolean);
	if (tokens.length === 0) return null;
	const rule = ICON_RULES.find(
		(candidate) =>
			(candidate.all?.every((token) => tokens.includes(token)) ?? true) &&
			(candidate.any?.some((token) => tokens.includes(token)) ?? true),
	);
	return rule?.icon ?? null;
}

/**
 * One icon per entity, in order of intent: the icon its owner set in Home
 * Assistant, then the device class, then the app a media player belongs to,
 * then the domain.
 */
export function entityIcon(
	entityId: string,
	deviceClass?: string,
	icon?: unknown,
): LucideIcon {
	const custom = iconFromAttribute(icon);
	if (custom) return custom;
	if (deviceClass && CLASS_ICONS[deviceClass]) return CLASS_ICONS[deviceClass];
	const domain = entityId.split(".")[0] ?? "";
	if (domain === "media_player") {
		const brand = BRANDS.find((candidate) => candidate.match.test(entityId));
		if (brand) return brand.icon;
	}
	return DOMAIN_ICONS[domain] ?? Power;
}

const BRANDS: { match: RegExp; label: string; icon: LucideIcon }[] = [
	{ match: /spotify/i, label: "Spotify", icon: SpotifyIcon },
	{ match: /apple[\s_-]?tv|appletv/i, label: "Apple TV", icon: AppleTvIcon },
	{ match: /homepod|home[\s_-]?pod/i, label: "HomePod", icon: HomePodIcon },
	{ match: /tesla/i, label: "Tesla", icon: TeslaIcon },
	{ match: /netflix/i, label: "Netflix", icon: Play },
	{ match: /youtube/i, label: "YouTube", icon: Play },
	{ match: /jellyfin|plex/i, label: "Media server", icon: Play },
	{ match: /nest/i, label: "Nest", icon: Tv },
	{ match: /samsung/i, label: "Samsung", icon: Tv },
];

/** Resolves the app a media player is showing, falling back to its domain. */
export function brandIcon(input: {
	appName?: string;
	source?: string;
	entityId: string;
}): { label: string; icon: LucideIcon } {
	const haystack = `${input.appName ?? ""} ${input.source ?? ""} ${
		input.entityId.split(".")[1] ?? ""
	}`;
	const brand = BRANDS.find((candidate) => candidate.match.test(haystack));
	if (brand) return { label: brand.label, icon: brand.icon };
	return { label: "", icon: entityIcon(input.entityId) };
}
