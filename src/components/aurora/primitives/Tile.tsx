import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../../lib/utils";
import { type BadgeTone, IconBadge } from "./IconBadge";
import { RingGauge } from "./RingGauge";

export interface TileProps {
	label: string;
	value: string;
	icon?: LucideIcon;
	photo?: string;
	badge?: string;
	ring?: { fraction: number; label: string };
	active?: boolean;
	disabled?: boolean;
	onClick?: () => void;
	className?: string;
}

function toneFor(active?: boolean, disabled?: boolean): BadgeTone {
	if (disabled) return "offline";
	return active ? "active" : "muted";
}

/**
 * The wall tile: icon or photo, label, value, optional ring and elapsed badge.
 * Used by room sections, and by any future grid of entities.
 */
export function Tile({
	label,
	value,
	icon,
	photo,
	badge,
	ring,
	active,
	disabled,
	onClick,
	className,
}: TileProps) {
	return (
		<button
			type="button"
			disabled={disabled || !onClick}
			onClick={onClick}
			aria-label={`${label} ${value}`}
			className={cn(
				"flex flex-col gap-2 rounded-2xl p-3 text-left",
				"bg-white/5 ring-1 ring-white/10 ring-inset transition-colors",
				active && "bg-white/10",
				onClick && !disabled && "cursor-pointer hover:bg-white/10",
				disabled && "opacity-60",
				className,
			)}
		>
			<span className="flex items-start justify-between gap-2">
				{photo ? (
					<img
						src={photo}
						alt={label}
						className="h-9 w-9 rounded-full object-cover"
					/>
				) : icon ? (
					<IconBadge icon={icon} tone={toneFor(active, disabled)} size="md" />
				) : null}
				{badge ? (
					<span className="rounded-full bg-black/40 px-1.5 py-0.5 text-[10px] font-medium text-white/70">
						{badge}
					</span>
				) : null}
			</span>

			<span className="flex min-w-0 items-end justify-between gap-2">
				<span className="min-w-0">
					<span className="block truncate text-[11px] font-medium text-white/50">
						{label}
					</span>
					<span
						className={cn(
							"block truncate text-sm font-semibold",
							active ? "text-white" : "text-white/70",
						)}
					>
						{value}
					</span>
				</span>
				{ring ? (
					<RingGauge fraction={ring.fraction} label={ring.label} />
				) : null}
			</span>
		</button>
	);
}

export function TileGrid({ children }: { children: ReactNode }) {
	return <div className="grid grid-cols-2 gap-3">{children}</div>;
}
