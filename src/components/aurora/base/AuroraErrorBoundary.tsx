import type React from "react";
import { Component } from "react";
import { cn } from "../../../lib/utils";

interface AuroraErrorBoundaryProps {
	children: React.ReactNode;
	fallback?: React.ReactNode;
	className?: string;
	label?: string;
}

interface AuroraErrorBoundaryState {
	error: Error | null;
}

/**
 * Isolates cards calling throw-on-error @hakit/core hooks (useWeather, useLogs)
 * so one misconfigured or offline entity never takes down the dashboard grid.
 */
export class AuroraErrorBoundary extends Component<
	AuroraErrorBoundaryProps,
	AuroraErrorBoundaryState
> {
	state: AuroraErrorBoundaryState = { error: null };

	static getDerivedStateFromError(error: Error): AuroraErrorBoundaryState {
		return { error };
	}

	override render() {
		if (this.state.error) {
			if (this.props.fallback !== undefined) {
				return this.props.fallback;
			}
			return (
				<div
					role="alert"
					className={cn(
						"w-full h-full rounded-[24px] bg-zinc-900/90 border border-rose-500/25 p-4 flex flex-col justify-between text-left",
						this.props.className,
					)}
				>
					<span className="text-xs font-semibold uppercase tracking-wider text-rose-400">
						{this.props.label || "Card Unavailable"}
					</span>
					<p className="text-xs text-zinc-400 line-clamp-2">
						{this.state.error.message || "Entity stream error"}
					</p>
				</div>
			);
		}
		return this.props.children;
	}
}
