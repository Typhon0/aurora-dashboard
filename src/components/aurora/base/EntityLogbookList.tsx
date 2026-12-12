import { type EntityName, useLogs } from "@hakit/core";
import { Activity } from "lucide-react";
import type React from "react";
import { withUniqueLogKeys } from "../../../lib/historyUtils";
import { cn } from "../../../lib/utils";

interface EntityLogbookListProps {
	entityId: EntityName;
	hoursToShow?: number;
	maxItems?: number;
	renderIcon?: (state: string) => React.ReactNode;
	className?: string;
}

export function EntityLogbookList({
	entityId,
	hoursToShow = 24,
	maxItems = 25,
	renderIcon,
	className,
}: EntityLogbookListProps) {
	const logs = useLogs(entityId, { hoursToShow });

	if (logs.length === 0) {
		return (
			<div className="py-8 text-center text-xs text-zinc-500">
				No activity recorded in the last {hoursToShow}h.
			</div>
		);
	}

	return (
		<div
			className={cn(
				"space-y-2.5 overflow-y-auto custom-scrollbar [contain:content] will-change-[scroll-position]",
				className,
			)}
		>
			{withUniqueLogKeys(logs.slice(0, maxItems)).map(({ key, entry: evt }) => {
				const stateLabel = evt.state || evt.message || evt.name || "Changed";
				const actorLabel = evt.context_name || evt.source || "Home Assistant";
				const timeStr = new Date(evt.when * 1000).toLocaleTimeString([], {
					hour: "2-digit",
					minute: "2-digit",
				});
				return (
					<div
						key={key}
						className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5"
					>
						<div className="flex items-center gap-3 min-w-0">
							<div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 shrink-0">
								{renderIcon ? (
									renderIcon(stateLabel)
								) : (
									<Activity className="w-4 h-4" />
								)}
							</div>
							<div className="flex flex-col min-w-0">
								<span className="text-sm font-medium text-zinc-200 truncate">
									{stateLabel}
								</span>
								<span className="text-[10px] text-zinc-500 truncate">
									{actorLabel}
								</span>
							</div>
						</div>
						<span className="text-xs text-zinc-500 shrink-0 ml-2">
							{timeStr}
						</span>
					</div>
				);
			})}
		</div>
	);
}
