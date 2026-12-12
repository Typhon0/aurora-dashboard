import { HassConnect, useHass } from "@hakit/core";
import { type ReactNode, useEffect, useState } from "react";
import "./index.css";
import { AuroraToaster } from "./components/providers/AuroraToaster";
import { ThemeProvider } from "./components/providers/ThemeProvider";
import { describeMissingConfig, readRuntimeConfig } from "./lib/runtimeConfig";
import { Dashboard } from "./views/Dashboard";

// Credentials come from the runtime `config.js` (written by the container or
// the dev server), never from the bundle.
const runtime =
	typeof window === "undefined" ? undefined : window.__AURORA_CONFIG__;
const { haUrl: hassUrl, haToken: hassToken } = readRuntimeConfig(runtime);
const configProblem = describeMissingConfig({
	haUrl: hassUrl,
	haToken: hassToken,
});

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
			{configProblem ? (
				<CenteredMessage title={configProblem} />
			) : (
				<HassConnect hassUrl={hassUrl} hassToken={hassToken}>
					<ConnectionGate>
						<Dashboard />
					</ConnectionGate>
				</HassConnect>
			)}
			<AuroraToaster />
		</ThemeProvider>
	);
}

export default App;
