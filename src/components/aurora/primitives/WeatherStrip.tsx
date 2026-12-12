import type { LucideIcon } from "lucide-react";
import { cn } from "../../../lib/utils";

export interface StripItem {
	key: string;
	label: string;
	icon: LucideIcon;
	primary: string;
	secondary?: string;
}

/** Hourly or daily forecast row: label, condition icon, value. */
export function WeatherStrip({
	items,
	className,
}: {
	items: StripItem[];
	className?: string;
}) {
	if (items.length === 0) return null;

	return (
		<div className={cn("flex items-start justify-between gap-2", className)}>
			{items.map((item) => {
				const Icon = item.icon;
				return (
					<div
						key={item.key}
						className="flex min-w-0 flex-1 flex-col items-center gap-1"
					>
						<span className="truncate text-[10px] font-medium text-white/40">
							{item.label}
						</span>
						<Icon className="h-4 w-4 text-white/60" aria-hidden="true" />
						<span className="text-[11px] font-semibold text-white/90">
							{item.primary}
						</span>
						{item.secondary ? (
							<span className="text-[10px] text-white/40">
								{item.secondary}
							</span>
						) : null}
					</div>
				);
			})}
		</div>
	);
}
