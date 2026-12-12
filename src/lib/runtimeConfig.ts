export interface RuntimeConfig {
	haUrl: string;
	haToken: string;
}

declare global {
	interface Window {
		__AURORA_CONFIG__?: Partial<RuntimeConfig>;
	}
}

/**
 * The container writes `config.js` at startup and the Vite dev server serves
 * the same file from `.env`, so no credential is ever inlined in the bundle.
 */
export function readRuntimeConfig(
	runtime?: Partial<RuntimeConfig>,
): RuntimeConfig {
	return {
		haUrl: runtime?.haUrl || "",
		haToken: runtime?.haToken || "",
	};
}

export function describeMissingConfig(config: RuntimeConfig): string | null {
	if (!config.haUrl) return "Home Assistant URL is not configured";
	if (!config.haToken) return "Home Assistant token is not configured";
	return null;
}
