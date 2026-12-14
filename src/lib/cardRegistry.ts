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
	Droplets,
	Fan,
	Gauge,
	Hourglass,
	Image,
	LayoutGrid,
	Lightbulb,
	List,
	Lock,
	type LucideIcon,
	MonitorSpeaker,
	MousePointerClick,
	Palette,
	Play,
	PlugZap,
	Power,
	Refrigerator,
	Shield,
	SlidersHorizontal,
	Thermometer,
	Trash2,
	UserRound,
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
	| "ev_charger"
	| "family"
	| "fan"
	| "fridge"
	| "garbage_collection"
	| "gauge"
	| "light"
	| "lock"
	| "media_player"
	| "nest_hub"
	| "number"
	| "person"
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
	| "water_heater"
	| "weather";

/**
 * How a room cell should be drawn. `domain` keeps the per-domain card of the
 * entity's own domain; every other kind names a composite card that owns more
 * than one entity of the same appliance.
 */
export type RoomCellKind =
	| "domain"
	| "water_heater"
	| "ev_charger"
	| "vehicle_cell"
	| "fridge"
	| "nest_hub"
	| "person"
	| "group_light"
	| "shortcut";

/**
 * One room cell, described without any entity id baked in: the resolver fills
 * it from whatever a home exposes. Every secondary id is optional, and each
 * card falls back to the primary entity's own attributes when it is missing.
 */
export interface RoomCellSpec {
	kind: RoomCellKind;
	entityId: string;
	/**
	 * Identity of the cell when it is not the entity it points at: two
	 * shortcuts of one room share the room's light, so the entity id alone
	 * would let one cell overwrite the other in `cellSpecs`.
	 */
	cellId?: string;
	/** Lights of one group, toggled together. */
	entityIds?: string[];
	/** Any other entity of the same appliance the card may read. */
	secondaryEntityIds?: string[];
	temperatureSensorId?: string;
	chargingBinaryId?: string;
	targetNumberId?: string;
	powerEntityId?: string;
	/** Reading that names a station's own state, e.g. `..._status_description`. */
	statusEntityId?: string;
	toggleEntityId?: string;
	currentLimitEntityId?: string;
	doorEntityId?: string;
	ecoSwitchEntityId?: string;
	trackerEntityId?: string;
	lastChangedEntityId?: string;
	scheduleEntityId?: string;
	tapTargetEntityId?: string;
	startScriptEntityId?: string;
	lockEntityId?: string;
	leaveScriptEntityId?: string;
	/** Player of a smart display: artwork, transport and volume. */
	mediaPlayerEntityId?: string;
	/** `sensor.<hub>_timers`, the reading that carries the timers list. */
	timersEntityId?: string;
	/** `sensor.<hub>_alarms`, the reading that carries the alarms list. */
	alarmsEntityId?: string;
	alarmVolumeEntityId?: string;
	dndSwitchEntityId?: string;
	rebootButtonEntityId?: string;
	labelOverride?: string;
	unavailableLabel?: string;
	idleLabel?: string;
	stateDisplay?: string;
	/** Hours during which a boost timer cannot be started. */
	lockedHours?: [number, number];
	gender?: "m" | "f";
	disableHoldModal?: boolean;
}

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
	/**
	 * Header parts of a section. `undefined` reads as `true`, so a dashboard
	 * saved before these existed keeps drawing its whole header.
	 */
	showTitle?: boolean;
	showSubtitle?: boolean;
	showStatus?: boolean;
	/** Room this section belongs to, so its cells resolve to composite cards. */
	roomKey?: string;
	/** Pre-resolved cells, keyed by the entity that represents the cell. */
	cellSpecs?: Record<string, RoomCellSpec>;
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
	/**
	 * How the add-card dialog opens for this type: on the devices of the home
	 * (`default`, added in one click), on the devices with a tab back to the
	 * entity list (`optional`), or on the entity list alone.
	 */
	deviceSelection?: "default" | "optional";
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
		deviceSelection: "optional",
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
		deviceSelection: "optional",
		defaultSize: "control",
	},
	{
		type: "fan",
		label: "Fan",
		icon: Fan,
		domain: "fan",
		selectionMode: "single",
		deviceSelection: "optional",
		defaultSize: "control",
	},
	{
		type: "cover",
		label: "Cover",
		icon: Blinds,
		domain: "cover",
		selectionMode: "single",
		deviceSelection: "optional",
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
		deviceSelection: "optional",
		defaultSize: "button",
	},
	{
		type: "media_player",
		label: "Media Player",
		icon: Play,
		domain: "media_player",
		selectionMode: "single",
		deviceSelection: "optional",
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
		deviceSelection: "optional",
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
		deviceSelection: "optional",
		defaultSize: "control",
	},
	{
		type: "vacuum",
		label: "Vacuum",
		icon: Bot,
		domain: "vacuum",
		selectionMode: "single",
		deviceSelection: "optional",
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
		defaultSize: "tall",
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
		deviceSelection: "default",
		defaultSize: "bigsquare",
	},
	{
		type: "water_heater",
		label: "Ballon ECS",
		icon: Droplets,
		domain: "water_heater",
		selectionMode: "single",
		relatedDomain: ["sensor", "binary_sensor", "number", "select", "climate"],
		relatedLabel: "Sondes & consigne du ballon (optionnel)",
		deviceSelection: "default",
		defaultSize: "button",
	},
	{
		type: "ev_charger",
		label: "Borne de recharge",
		icon: PlugZap,
		domain: ["sensor", "binary_sensor", "switch", "button", "number", "select"],
		selectionMode: "single",
		relatedDomain: ["sensor", "switch", "button", "number"],
		relatedLabel: "Puissance & commande de la borne (optionnel)",
		deviceSelection: "default",
		defaultSize: "button",
	},
	{
		type: "fridge",
		label: "Appareil froid",
		icon: Refrigerator,
		domain: ["sensor", "binary_sensor", "switch", "climate"],
		selectionMode: "single",
		relatedDomain: ["sensor", "binary_sensor", "switch"],
		relatedLabel: "Porte & mode éco (optionnel)",
		deviceSelection: "default",
		defaultSize: "button",
	},
	{
		type: "nest_hub",
		label: "Nest Hub / Écran",
		icon: MonitorSpeaker,
		domain: ["media_player", "sensor", "number", "switch"],
		selectionMode: "single",
		relatedDomain: ["media_player", "sensor", "number", "switch", "button"],
		relatedLabel: "Minuteurs, alarmes & réglages du hub (optionnel)",
		deviceSelection: "default",
		defaultSize: "button",
	},
	{
		type: "person",
		label: "Personne",
		icon: UserRound,
		domain: "person",
		selectionMode: "single",
		relatedDomain: ["sensor", "device_tracker", "binary_sensor"],
		relatedLabel: "Dernier changement & traceur (optionnel)",
		defaultSize: "button",
	},
];

export const getCardRegistryEntry = (
	type: string,
): CardRegistryEntry | undefined => {
	return CARD_REGISTRY.find((entry) => entry.type === type);
};
