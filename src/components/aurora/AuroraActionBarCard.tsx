import { type EntityName, useEntity, useService } from "@hakit/core";
import { useState } from "react";
import { formatElapsed } from "../../lib/elapsed";
import { entityIcon } from "../../lib/entityIcon";
import { labelFor } from "../../lib/stateLabels";
import { cn } from "../../lib/utils";
import { Card } from "../ui/card";
import { Chip } from "./primitives/Chip";
import { SectionHeader } from "./primitives/SectionHeader";

function ActionChip({ entityId }: { entityId: EntityName }) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	const scenes = useService("scene");
	const scripts = useService("script");
	const buttons = useService("button");
	const inputButtons = useService("input_button");
	const [revealed, setRevealed] = useState(false);

	if (!entity) return null;

	const domain = entityId.split(".")[0] ?? "";
	const offline = entity.state === "unavailable" || entity.state === "unknown";

	const run = () => {
		if (domain === "scene") {
			void scenes.turnOn({ target: entityId }).catch(() => {});
			return;
		}
		if (domain === "script") {
			void scripts.turnOn({ target: entityId }).catch(() => {});
			return;
		}
		if (domain === "button") {
			void buttons.press({ target: entityId }).catch(() => {});
			return;
		}
		if (domain === "input_button") {
			void inputButtons.press({ target: entityId }).catch(() => {});
		}
	};

	const lastTriggered =
		typeof entity.attributes.last_triggered === "string"
			? formatElapsed(entity.attributes.last_triggered, Date.now())
			: null;

	return (
		<div className="flex min-w-0 flex-col gap-1" data-testid="action-chip">
			<Chip
				icon={entityIcon(
					entityId,
					String(entity.attributes.device_class ?? ""),
					entity.attributes.icon,
				)}
				label={entity.attributes.friendly_name || entityId}
				value={labelFor({
					entity_id: entity.entity_id,
					state: entity.state,
					attributes: entity.attributes as Record<string, unknown>,
				})}
				tone={offline ? "offline" : "muted"}
				disabled={offline}
				onClick={offline ? undefined : run}
				onLongPress={
					lastTriggered ? () => setRevealed((open) => !open) : undefined
				}
			/>
			{revealed && lastTriggered ? (
				<span className="px-3 text-[10px] text-white/40">
					Last run {lastTriggered}
				</span>
			) : null}
		</div>
	);
}

/** Footer row of scenes, scripts and buttons, sized for a thumb on a wall. */
export function AuroraActionBarCard({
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
					No action linked
				</div>
			) : (
				<div className="flex flex-wrap items-start gap-2">
					{entityIds.map((id) => (
						<ActionChip key={id} entityId={id} />
					))}
				</div>
			)}
		</Card>
	);
}
