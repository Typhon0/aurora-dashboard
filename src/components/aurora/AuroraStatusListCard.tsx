import { type EntityName, useEntity } from "@hakit/core";
import { entityIcon } from "../../lib/entityIcon";
import { labelFor } from "../../lib/stateLabels";
import { cn } from "../../lib/utils";
import { Card } from "../ui/card";
import { Chip } from "./primitives/Chip";
import type { BadgeTone } from "./primitives/IconBadge";
import { SectionHeader } from "./primitives/SectionHeader";

function toneFor(state: string): BadgeTone {
	if (state === "unavailable" || state === "unknown") return "offline";
	if (state === "on" || state === "home" || state === "locked") return "active";
	return "muted";
}

function StatusChip({ entityId }: { entityId: EntityName }) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	if (!entity) return null;

	return (
		<Chip
			icon={entityIcon(
				entity.entity_id,
				String(entity.attributes.device_class ?? ""),
				entity.attributes.icon,
			)}
			label={entity.attributes.friendly_name || entityId}
			value={labelFor({
				entity_id: entity.entity_id,
				state: entity.state,
				attributes: entity.attributes as Record<string, unknown>,
			})}
			tone={toneFor(entity.state)}
		/>
	);
}

/** A column of read-only chips: tariff, lock, alarm, anything worth a glance. */
export function AuroraStatusListCard({
	title,
	entityIds,
	className,
}: {
	title?: string;
	entityIds: EntityName[];
	className?: string;
}) {
	return (
		<Card
			className={cn(
				"h-full flex flex-col gap-3 border-0 p-4 overflow-hidden",
				"bg-white/[0.03] backdrop-blur-xl",
				className,
			)}
		>
			{title ? <SectionHeader title={title} /> : null}
			{entityIds.length === 0 ? (
				<div className="rounded-xl border border-dashed border-white/10 py-4 text-center text-xs italic text-white/40">
					No status linked
				</div>
			) : (
				<div className="flex flex-col gap-2">
					{entityIds.map((id) => (
						<StatusChip key={id} entityId={id} />
					))}
				</div>
			)}
		</Card>
	);
}
