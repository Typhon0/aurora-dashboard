import {
	Activity,
	Blinds,
	Bot,
	Calendar,
	Camera,
	Car,
	Clock,
	CloudSun,
	DoorOpen,
	Fan,
	Gauge,
	Hourglass,
	Image,
	LayoutGrid,
	Lightbulb,
	List,
	Lock,
	type LucideIcon,
	MousePointerClick,
	Palette,
	Play,
	Power,
	Shield,
	SlidersHorizontal,
	Thermometer,
	Trash2,
	Users,
	Zap,
} from "lucide-react";

export type CardSize =
	| "button"
	| "control"
	| "widget"
	| "feature"
	| "bigsquare"
	| "tall"
	| "xtall";

export type CardSelectionMode = "none" | "single" | "multi";

export type CardType =
	| "actions"
	| "alarm"
	| "area"
	| "binary_sensor"
	| "button"
	| "calendar"
	| "camera"
	| "car"
	| "climate"
	| "cover"
	| "entities"
	| "family"
	| "fan"
	| "garbage_collection"
	| "gauge"
	| "light"
	| "lock"
	| "media_player"
	| "number"
	| "picture"
	| "scene"
	| "select"
	| "sensor"
	| "status_list"
	| "switch"
	| "time"
	| "timer"
	| "trigger"
	| "vacuum"
	| "weather";

export interface CardConfig {
	id: string;
	type: CardType;
	entityId: string;
	entityIds?: string[];
	relatedEntityIds?: string[];
	title?: string;
	subtitle?: string;
	/** Heating schedule and its target, shown as the room status line. */
	statusEntityId?: string;
	targetEntityId?: string;
	size: CardSize;
}

export interface CardRegistryEntry {
	type: CardType;
	label: string;
	icon: LucideIcon;
	domain?: string | string[];
	selectionMode: CardSelectionMode;
	optionalEntity?: boolean;
	relatedDomain?: string | string[];
	relatedLabel?: string;
	defaultSize: CardSize;
}

export const CARD_REGISTRY: CardRegistryEntry[] = [
	{
		type: "time",
		label: "Time",
		icon: Clock,
		domain: "timer",
		selectionMode: "single",
		optionalEntity: true,
		defaultSize: "feature",
	},
	{
		type: "weather",
		label: "Weather",
		icon: CloudSun,
		domain: "weather",
		selectionMode: "single",
		defaultSize: "bigsquare",
	},
	{
		type: "light",
		label: "Light",
		icon: Lightbulb,
		domain: "light",
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "switch",
		label: "Switch",
		icon: Power,
		domain: ["switch", "input_boolean"],
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "button",
		label: "Button",
		icon: MousePointerClick,
		domain: ["button", "switch", "input_boolean"],
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "climate",
		label: "Climate",
		icon: Thermometer,
		domain: "climate",
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "fan",
		label: "Fan",
		icon: Fan,
		domain: "fan",
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "cover",
		label: "Cover",
		icon: Blinds,
		domain: "cover",
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "sensor",
		label: "Sensor",
		icon: Activity,
		domain: "sensor",
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "binary_sensor",
		label: "Binary Sensor",
		icon: DoorOpen,
		domain: "binary_sensor",
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "gauge",
		label: "Gauge",
		icon: Gauge,
		domain: "sensor",
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "number",
		label: "Number",
		icon: SlidersHorizontal,
		domain: ["number", "input_number"],
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "select",
		label: "Select",
		icon: List,
		domain: ["select", "input_select"],
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "lock",
		label: "Lock",
		icon: Lock,
		domain: "lock",
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "media_player",
		label: "Media Player",
		icon: Play,
		domain: "media_player",
		selectionMode: "single",
		defaultSize: "feature",
	},
	{
		type: "scene",
		label: "Scene",
		icon: Palette,
		domain: "scene",
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "timer",
		label: "Timer",
		icon: Hourglass,
		domain: "timer",
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "trigger",
		label: "Trigger",
		icon: Zap,
		domain: ["script", "scene", "button", "automation"],
		selectionMode: "single",
		defaultSize: "button",
	},
	{
		type: "picture",
		label: "Picture",
		icon: Image,
		domain: ["light", "cover", "media_player", "switch"],
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "camera",
		label: "Camera",
		icon: Camera,
		domain: "camera",
		selectionMode: "single",
		relatedDomain: "binary_sensor",
		relatedLabel: "Capteur de mouvement (optionnel)",
		defaultSize: "bigsquare",
	},
	{
		type: "calendar",
		label: "Calendar",
		icon: Calendar,
		domain: "calendar",
		selectionMode: "single",
		optionalEntity: true,
		defaultSize: "feature",
	},
	{
		type: "alarm",
		label: "Alarm",
		icon: Shield,
		domain: "alarm_control_panel",
		selectionMode: "single",
		relatedDomain: "binary_sensor",
		relatedLabel: "Capteurs de sécurité liés (optionnel)",
		defaultSize: "control",
	},
	{
		type: "vacuum",
		label: "Vacuum",
		icon: Bot,
		domain: "vacuum",
		selectionMode: "single",
		defaultSize: "control",
	},
	{
		type: "garbage_collection",
		label: "Garbage Collection",
		icon: Trash2,
		domain: ["calendar", "sensor"],
		selectionMode: "single",
		optionalEntity: true,
		defaultSize: "feature",
	},
	{
		type: "entities",
		label: "Entities List",
		icon: List,
		domain: "*",
		selectionMode: "multi",
		defaultSize: "feature",
	},
	{
		type: "actions",
		label: "Action Bar",
		icon: Play,
		domain: ["script", "scene", "button", "input_button"],
		selectionMode: "multi",
		defaultSize: "feature",
	},
	{
		type: "status_list",
		label: "Status List",
		icon: List,
		domain: "*",
		selectionMode: "multi",
		defaultSize: "feature",
	},
	{
		type: "area",
		label: "Room",
		icon: LayoutGrid,
		domain: "*",
		selectionMode: "multi",
		defaultSize: "bigsquare",
	},
	{
		type: "family",
		label: "Family",
		icon: Users,
		domain: "person",
		selectionMode: "multi",
		defaultSize: "feature",
	},
	{
		type: "car",
		label: "Vehicle",
		icon: Car,
		domain: ["lock", "sensor", "binary_sensor", "switch"],
		selectionMode: "single",
		relatedDomain: ["sensor", "binary_sensor", "switch", "climate", "lock"],
		relatedLabel: "Capteurs & commandes du véhicule (optionnel)",
		defaultSize: "bigsquare",
	},
];

export const getCardRegistryEntry = (
	type: string,
): CardRegistryEntry | undefined => {
	return CARD_REGISTRY.find((entry) => entry.type === type);
};
