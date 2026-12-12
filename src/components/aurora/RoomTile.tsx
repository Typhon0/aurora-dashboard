import { type EntityName, useEntity, useService } from "@hakit/core";
import { formatElapsed } from "../../lib/elapsed";
import { entityIcon } from "../../lib/entityIcon";
import { formatMetric, metricFraction, metricRange } from "../../lib/metrics";
import { labelFor } from "../../lib/stateLabels";
import { Tile } from "./primitives/Tile";

const ACTIVE_STATES = new Set(["on", "playing", "home", "active", "open"]);

const ACTIONABLE_DOMAINS = new Set([
	"light",
	"switch",
	"fan",
	"media_player",
	"scene",
	"script",
]);

/**
 * One entity as a wall tile. Shared by the room section and its detail sheet so
 * a tile cannot look or behave differently in the two places.
 */
export function RoomTile({ entityId }: { entityId: EntityName }) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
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

	return (
		<Tile
			label={entity.attributes.friendly_name || entityId}
			value={value}
			icon={photo ? undefined : entityIcon(entityId, deviceClass)}
			photo={photo}
			badge={
				domain === "person"
					? formatElapsed(String(entity.last_changed ?? ""), Date.now())
					: undefined
			}
			ring={
				fraction !== null && range
					? { fraction, label: formatMetric(numeric) }
					: undefined
			}
			active={!offline && ACTIVE_STATES.has(entity.state)}
			disabled={offline}
			onClick={actionable ? run : undefined}
		/>
	);
}
