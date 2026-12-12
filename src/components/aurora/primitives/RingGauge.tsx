export function RingGauge({
	fraction,
	label,
	size = 44,
}: {
	fraction: number;
	label: string;
	size?: number;
}) {
	const radius = size / 2 - 3;
	const circumference = 2 * Math.PI * radius;
	const clamped = Math.min(1, Math.max(0, fraction));

	return (
		<span
			className="relative inline-flex shrink-0 items-center justify-center"
			style={{ width: size, height: size }}
		>
			<svg
				width={size}
				height={size}
				viewBox={`0 0 ${size} ${size}`}
				className="-rotate-90"
				aria-hidden="true"
			>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					strokeWidth={2}
					stroke="currentColor"
					className="text-white/10"
				/>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={radius}
					fill="none"
					strokeWidth={2}
					strokeLinecap="round"
					stroke="currentColor"
					className="text-amber-300"
					strokeDasharray={circumference}
					strokeDashoffset={circumference * (1 - clamped)}
				/>
			</svg>
			<span className="absolute text-[10px] font-semibold text-white/80">
				{label}
			</span>
		</span>
	);
}
