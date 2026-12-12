import { HassConnect, useHass } from "@hakit/core";
import { lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import { Toaster } from "sonner";
import "./index.css";
import { ThemeProvider } from "./components/providers/ThemeProvider";
import { describeMissingConfig, readRuntimeConfig } from "./lib/runtimeConfig";
import { Dashboard } from "./views/Dashboard";

// Demo mode is a build-time switch. Loading it dynamically keeps demo code —
// including HassConnectFake's store seeding — out of the production bundle.
const DemoDashboard = lazy(() =>
	import("./views/DemoDashboard").then((m) => ({ default: m.DemoDashboard })),
);
const HassConnectFake = lazy(() =>
	import("./demo/HassConnectFake").then((m) => ({
		default: m.HassConnectFake,
	})),
);

// Credentials come from the runtime `config.js` (written by the container or
// the dev server), never from the bundle.
const runtime =
	typeof window === "undefined" ? undefined : window.__AURORA_CONFIG__;
const { haUrl: hassUrl, haToken: hassToken } = readRuntimeConfig(runtime);
const configProblem = describeMissingConfig({
	haUrl: hassUrl,
	haToken: hassToken,
});
const isDemo = import.meta.env.VITE_DEMO === "1";

const SLOW_CONNECTION_MS = 10_000;

function CenteredMessage({
	title,
	detail,
}: {
	title: string;
	detail?: string;
}) {
	return (
		<div className="flex h-screen w-full items-center justify-center bg-black px-6">
			<div className="max-w-md text-center">
				<p className="text-lg font-medium text-white">{title}</p>
				{detail && <p className="mt-2 text-sm text-white/50">{detail}</p>}
			</div>
		</div>
	);
}

/**
 * Cards read entities with `useEntity()`, which throws while the store is empty.
 * The WebSocket delivers states only after mount, so rendering the dashboard
 * immediately crashes on the first card. Wait for the store to be hydrated.
 */
function ConnectionGate({ children }: { children: ReactNode }) {
	const ready = useHass((s) => s.ready);
	const [slow, setSlow] = useState(false);

	useEffect(() => {
		if (ready) return;
		const timer = setTimeout(() => setSlow(true), SLOW_CONNECTION_MS);
		return () => clearTimeout(timer);
	}, [ready]);

	if (ready) return <>{children}</>;
	if (slow) {
		return (
			<CenteredMessage
				title="Home Assistant ne répond pas"
				detail={`Connexion à ${hassUrl || "(VITE_HA_URL vide)"} impossible, ou jeton refusé. Rien ne fonctionnera tant que les états ne sont pas reçus.`}
			/>
		);
	}
	return <CenteredMessage title="Connexion à Home Assistant…" />;
}

function App() {
	return (
		<ThemeProvider defaultTheme="dark" enableSystem>
			{isDemo ? (
				<Suspense fallback={null}>
					<HassConnectFake>
						<DemoDashboard />
					</HassConnectFake>
				</Suspense>
			) : configProblem ? (
				<CenteredMessage title={configProblem} />
			) : (
				<HassConnect hassUrl={hassUrl} hassToken={hassToken}>
					<ConnectionGate>
						<Dashboard />
					</ConnectionGate>
				</HassConnect>
			)}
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
		</ThemeProvider>
	);
}

export default App;
