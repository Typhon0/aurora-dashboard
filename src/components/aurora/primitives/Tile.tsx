import type { LucideIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "../../../lib/utils";
import { RingGauge } from "./RingGauge";

export interface TileProps {
	label: string;
	value: string;
	icon?: LucideIcon;
	photo?: string;
	/** Initial to draw when a person has no usable picture. */
	monogram?: string;
	badge?: string;
	ring?: { fraction: number; label: string };
	active?: boolean;
	disabled?: boolean;
	onClick?: () => void;
	className?: string;
}

function iconColorFor(active?: boolean, disabled?: boolean): string {
	if (disabled) return "text-zinc-600";
	return active ? "text-amber-300" : "text-zinc-400";
}

/**
 * The wall tile: icon or photo, label, value, optional ring and elapsed badge.
 * Used by room sections, and by any future grid of entities.
 */
export function Tile({
	label,
	value,
	icon: Icon,
	photo,
	monogram,
	badge,
	ring,
	active,
	disabled,
	onClick,
	className,
}: TileProps) {
	const [brokenPhoto, setBrokenPhoto] = useState<string | undefined>(undefined);
	const showPhoto = Boolean(photo) && brokenPhoto !== photo;

	return (
		<button
			type="button"
			disabled={disabled || !onClick}
			onClick={onClick}
			aria-label={`${label} ${value}`}
			className={cn(
				"flex h-full min-w-0 flex-col justify-between gap-2 rounded-2xl p-2.5 sm:p-3.5 text-left",
				"bg-white/[0.06] ring-1 ring-white/[0.08] ring-inset transition-colors",
				active && "bg-white/[0.12] ring-white/15",
				onClick && !disabled && "cursor-pointer hover:bg-white/[0.11]",
				disabled && "opacity-60",
				className,
			)}
		>
			<span className="flex items-start justify-between gap-2">
				{showPhoto ? (
					<img
						src={photo}
						alt={label}
						onError={() => setBrokenPhoto(photo)}
						className="h-9 w-9 rounded-full object-cover"
					/>
				) : monogram ? (
					<span
						aria-hidden="true"
						className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white/80"
					>
						{monogram}
					</span>
				) : Icon ? (
					<Icon
						className={cn("h-6 w-6 shrink-0", iconColorFor(active, disabled))}
						aria-hidden="true"
					/>
				) : null}
				{badge ? (
					<span className="ml-auto shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium tabular-nums whitespace-nowrap text-white/80">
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

export function TileGrid({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("grid grid-cols-2 gap-2 sm:gap-2.5", className)}>
			{children}
		</div>
	);
}
