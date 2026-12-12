import type { LucideIcon } from "lucide-react";
import { useLongPress } from "../../../hooks/useLongPress";
import { cn } from "../../../lib/utils";
import { type BadgeTone, IconBadge } from "./IconBadge";

export function Chip({
	icon,
	label,
	value,
	tone = "muted",
	onClick,
	onLongPress,
	disabled,
	className,
}: {
	icon: LucideIcon;
	label: string;
	value?: string;
	tone?: BadgeTone;
	onClick?: () => void;
	onLongPress?: () => void;
	disabled?: boolean;
	className?: string;
}) {
	const longPress = useLongPress({
		onLongPress: () => onLongPress?.(),
		onTap: onClick,
	});
	const interactive = Boolean(onClick || onLongPress) && !disabled;

	return (
		<button
			type="button"
			disabled={!interactive}
			onClick={onLongPress ? undefined : onClick}
			{...(onLongPress ? longPress.handlers : {})}
			aria-label={value ? `${label} ${value}` : label}
			className={cn(
				"flex w-full items-center gap-2 rounded-full px-3 py-1.5 text-left",
				"bg-white/5 ring-1 ring-white/10 ring-inset",
				interactive && "cursor-pointer hover:bg-white/10",
				disabled && "opacity-60",
				className,
			)}
		>
			<IconBadge icon={icon} tone={tone} size="sm" />
			<span className="min-w-0 flex-1 truncate text-[11px] font-medium text-white/60">
				{label}
			</span>
			{value ? (
				<span className="shrink-0 text-[11px] font-semibold text-white/90">
					{value}
				</span>
			) : null}
		</button>
	);
}
