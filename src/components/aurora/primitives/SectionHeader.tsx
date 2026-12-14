import { ChevronRight } from "lucide-react";
import { cn } from "../../../lib/utils";

export function SectionHeader({
	title,
	subtitle,
	status,
	onOpen,
	className,
}: {
	title?: string;
	subtitle?: string;
	status?: string;
	onOpen?: () => void;
	className?: string;
}) {
	// A section may hide every part of its header. Collapse the row entirely
	// then: a header with nothing in it would leave dead space and an orphan
	// chevron above the cards.
	if (!title && !subtitle && !status) return null;

	const content = (
		<>
			<span className="min-w-0">
				{title ? (
					<span className="block truncate text-lg font-bold tracking-tight text-white">
						{title}
					</span>
				) : null}
				{status ? (
					<span className="flex items-baseline gap-1 text-[11px] font-medium text-amber-200/80">
						<span aria-hidden="true">•</span>
						<span className="truncate">{status}</span>
					</span>
				) : null}
				{subtitle ? (
					<span className="block truncate text-[11px] font-medium text-white/40">
						{subtitle}
					</span>
				) : null}
			</span>
			{onOpen ? (
				<ChevronRight
					className="mt-1 h-4 w-4 shrink-0 text-white/30"
					aria-hidden="true"
				/>
			) : null}
		</>
	);

	const classes = cn(
		"flex items-start justify-between gap-3 text-left",
		className,
	);

	if (!onOpen) return <div className={classes}>{content}</div>;

	return (
		<button
			type="button"
			onClick={onOpen}
			className={cn(classes, "cursor-pointer")}
			aria-label={`Open ${title || subtitle || status || "section"}`}
		>
			{content}
		</button>
	);
}
