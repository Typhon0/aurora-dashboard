import { Sunrise, Sunset } from "lucide-react";

const time = (value?: string) => {
	if (!value) return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return null;
	return date.toLocaleTimeString("fr-FR", {
		hour: "2-digit",
		minute: "2-digit",
	});
};

/** Sunrise and sunset, omitted entirely when Home Assistant has no value. */
export function SunTimes({
	sunrise,
	sunset,
}: {
	sunrise?: string;
	sunset?: string;
}) {
	const rise = time(sunrise);
	const set = time(sunset);
	if (!rise && !set) return null;

	return (
		<div className="flex items-center gap-2 text-[11px] text-white/50">
			{rise ? (
				<span className="flex items-center gap-1">
					<Sunrise className="h-3.5 w-3.5" aria-hidden="true" />
					{rise}
				</span>
			) : null}
			{set ? (
				<span className="flex items-center gap-1">
					<Sunset className="h-3.5 w-3.5" aria-hidden="true" />
					{set}
				</span>
			) : null}
		</div>
	);
}
