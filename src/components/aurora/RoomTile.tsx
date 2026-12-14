import { type EntityName, useEntity, useService } from "@hakit/core";
import { formatElapsed } from "../../lib/elapsed";
import { entityIcon } from "../../lib/entityIcon";
import { formatMetric, metricFraction, metricRange } from "../../lib/metrics";
import { labelFor } from "../../lib/stateLabels";
import { Tile } from "./primitives/Tile";

const ACTIVE_STATES = new Set(["on", "playing", "home", "active", "open"]);

/**
 * Domains `homeassistant.toggle` can drive: it maps to turn_on/turn_off for
 * climate and water heaters and to lock/unlock for locks. `timer` and `select`
 * have no toggle, so their tiles stay informational rather than failing a
 * service call on every tap.
 */
const ACTIONABLE_DOMAINS = new Set([
	"light",
	"switch",
	"fan",
	"media_player",
	"climate",
	"water_heater",
	"lock",
	"scene",
	"script",
]);

/** Domains that carry their own room temperature in `current_temperature`. */
const TEMPERATURE_DOMAINS = new Set(["climate", "water_heater"]);

/** How a numeric entity shows its measurement on the tile. */
export type TileMetricStyle = "ring" | "pill";

export interface RoomTileProps {
	entityId: EntityName;
	/** `ring` draws the gauge (default), `pill` prints the value top-right. */
	metricStyle?: TileMetricStyle;
	/** Temperature entity paired with this one, e.g. the fridge probe. */
	pairedTempEntityId?: EntityName;
}

/**
 * One entity as a wall tile. Shared by the room section and its detail sheet so
 * a tile cannot look or behave differently in the two places.
 */
export function RoomTile({
	entityId,
	metricStyle = "ring",
	pairedTempEntityId,
}: RoomTileProps) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const paired = useEntity(
		(pairedTempEntityId ?? "__none__.sensor") as EntityName,
		{ returnNullIfNotFound: true },
	);
	const service = useService("homeassistant");
	const scenes = useService("scene");
	const scripts = useService("script");

	if (!entity) return null;

	const domain = entityId.split(".")[0] ?? "";
	const deviceClass = String(entity.attributes.device_class ?? "");
	const unit =
		typeof entity.attributes.unit_of_measurement === "string"
			? entity.attributes.unit_of_measurement
			: undefined;
	const numeric = Number(entity.state);
	const measurable =
		unit !== undefined && entity.state !== "" && Number.isFinite(numeric);
	const range = metricRange(deviceClass);
	const fraction = measurable ? metricFraction(numeric, range) : null;

	const value = measurable
		? formatMetric(numeric, unit)
		: labelFor({
				entity_id: entity.entity_id,
				state: entity.state,
				attributes: entity.attributes as Record<string, unknown>,
			});
	const offline = entity.state === "unavailable" || entity.state === "unknown";
	const photo =
		typeof entity.attributes.entity_picture === "string"
			? entity.attributes.entity_picture
			: undefined;

	// The pill shows the measurement a second tile would otherwise repeat: the
	// paired appliance probe, then the thermostat's own reading, then the value
	// itself when the card is configured for pills.
	const pairedUnit =
		typeof paired?.attributes.unit_of_measurement === "string"
			? paired.attributes.unit_of_measurement
			: undefined;
	const pairedNumeric = Number(paired?.state);
	const pairedMetric =
		paired && paired.state !== "" && Number.isFinite(pairedNumeric)
			? formatMetric(pairedNumeric, pairedUnit)
			: undefined;
	const currentTemperature = Number(entity.attributes.current_temperature);
	const ownMetric =
		TEMPERATURE_DOMAINS.has(domain) && Number.isFinite(currentTemperature)
			? formatMetric(currentTemperature, "°")
			: undefined;

	const badge =
		domain === "person"
			? formatElapsed(String(entity.last_changed ?? ""), Date.now())
			: (pairedMetric ??
				ownMetric ??
				(metricStyle === "pill" && measurable
					? formatMetric(numeric, unit)
					: undefined));

	const run = () => {
		if (domain === "scene") {
			void scenes.turnOn({ target: entityId }).catch(() => {});
			return;
		}
		if (domain === "script") {
			void scripts.turnOn({ target: entityId }).catch(() => {});
			return;
		}
		void service.toggle({ target: entityId }).catch(() => {});
	};

	const actionable = ACTIONABLE_DOMAINS.has(domain) && !offline;
	// A person with no usable picture (or one that fails to load) still needs a face on the wall.
	const monogram =
		domain === "person"
			? (String(entity.attributes.friendly_name || entityId)
					.trim()
					.charAt(0)
					.toUpperCase() ?? "")
			: undefined;

	return (
		<Tile
			label={entity.attributes.friendly_name || entityId}
			value={value}
			icon={
				photo
					? undefined
					: entityIcon(entityId, deviceClass, entity.attributes.icon)
			}
			photo={photo}
			monogram={monogram || undefined}
			badge={badge}
			ring={
				metricStyle === "ring" && fraction !== null && range
					? { fraction, label: formatMetric(numeric) }
					: undefined
			}
			active={!offline && ACTIVE_STATES.has(entity.state)}
			disabled={offline}
			onClick={actionable ? run : undefined}
		/>
	);
}
