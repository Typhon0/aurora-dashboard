import {
	Activity,
	Blinds,
	Bot,
	Calendar,
	Camera,
	CloudSun,
	DoorOpen,
	Droplets,
	Fan,
	Flame,
	Hourglass,
	Lightbulb,
	Lock,
	type LucideIcon,
	Palette,
	Play,
	Power,
	Shield,
	SlidersHorizontal,
	Thermometer,
	Tv,
	Users,
	Zap,
} from "lucide-react";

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

export function entityIcon(entityId: string, deviceClass?: string): LucideIcon {
	if (deviceClass && CLASS_ICONS[deviceClass]) return CLASS_ICONS[deviceClass];
	const domain = entityId.split(".")[0] ?? "";
	return DOMAIN_ICONS[domain] ?? Power;
}

const BRANDS: { match: RegExp; label: string; icon: LucideIcon }[] = [
	{ match: /spotify/i, label: "Spotify", icon: Play },
	{ match: /apple\s?tv|appletv/i, label: "Apple TV", icon: Tv },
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
