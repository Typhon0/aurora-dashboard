import { Toaster } from "sonner";

/**
 * The one place that configures toasts, shared by the dashboard entry and the
 * demo entry so both surfaces look identical.
 */
export function AuroraToaster() {
	return (
		<Toaster
			position="top-right"
			theme="dark"
			toastOptions={{
				style: {
					background: "rgba(24, 24, 27, 0.92)",
					border: "1px solid rgba(255, 255, 255, 0.15)",
					boxShadow:
						"inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 12px 32px rgba(0, 0, 0, 0.55)",
					borderRadius: "12px",
					color: "white",
				},
			}}
		/>
	);
}
