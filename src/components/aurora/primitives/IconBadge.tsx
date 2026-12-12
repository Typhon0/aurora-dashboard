import type { LucideIcon } from "lucide-react";
import { cn } from "../../../lib/utils";

export type BadgeTone = "active" | "muted" | "offline";

const TONES: Record<BadgeTone, string> = {
	active: "bg-amber-400/15 text-amber-300 ring-amber-300/25",
	muted: "bg-white/5 text-zinc-400 ring-white/10",
	offline: "bg-white/[0.03] text-zinc-700 ring-white/5",
};

const SIZES = {
	sm: { box: "w-7 h-7 rounded-lg", icon: "w-4 h-4" },
	md: { box: "w-9 h-9 rounded-xl", icon: "w-5 h-5" },
} as const;

export function IconBadge({
	icon: Icon,
	tone = "muted",
	size = "md",
}: {
	icon: LucideIcon;
	tone?: BadgeTone;
	size?: keyof typeof SIZES;
}) {
	const scale = SIZES[size];
	return (
		<span
			className={cn(
				"inline-flex items-center justify-center ring-1 ring-inset",
				scale.box,
				TONES[tone],
			)}
			aria-hidden="true"
		>
			<Icon className={scale.icon} />
		</span>
	);
}
