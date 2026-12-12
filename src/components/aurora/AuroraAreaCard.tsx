// src/components/aurora/AuroraAreaCard.tsx
import { type EntityName, useEntity, useService } from "@hakit/core";
import { formatElapsed } from "../../lib/elapsed";
import { entityIcon } from "../../lib/entityIcon";
import { formatMetric, metricFraction, metricRange } from "../../lib/metrics";
import { labelFor } from "../../lib/stateLabels";
import { cn } from "../../lib/utils";
import { Card } from "../ui/card";
import { SectionHeader } from "./primitives/SectionHeader";
import { Tile, TileGrid } from "./primitives/Tile";

interface Props {
	title: string;
	subtitle?: string;
	status?: string;
	onOpen?: () => void;
	entityIds: EntityName[];
	className?: string;
}

const ACTIVE_STATES = new Set(["on", "playing", "home", "active", "open"]);

function RoomTile({ entityId }: { entityId: EntityName }) {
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
	const active = !offline && ACTIVE_STATES.has(entity.state);
	const actionable =
		domain === "light" ||
		domain === "switch" ||
		domain === "fan" ||
		domain === "media_player" ||
		domain === "scene" ||
		domain === "script";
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
			active={active}
			disabled={offline}
			onClick={actionable && !offline ? run : undefined}
		/>
	);
}

export function AuroraAreaCard({
	title,
	subtitle,
	status,
	onOpen,
	entityIds,
	className,
}: Props) {
	return (
		<Card
			className={cn(
				"h-full flex flex-col gap-0 border-0 p-5 overflow-hidden",
				"bg-white/[0.03] backdrop-blur-xl",
				className,
			)}
		>
			<SectionHeader
				title={title}
				subtitle={subtitle}
				status={status}
				onOpen={onOpen}
			/>

			{entityIds.length === 0 ? (
				<div className="mt-4 rounded-xl border border-dashed border-white/10 py-6 text-center text-xs italic text-white/40">
					No entities
				</div>
			) : (
				<div className="mt-4">
					<TileGrid>
						{entityIds.map((id) => (
							<RoomTile key={id} entityId={id} />
						))}
					</TileGrid>
				</div>
			)}
		</Card>
	);
}
