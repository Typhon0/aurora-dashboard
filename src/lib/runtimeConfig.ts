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

/**
 * Home Assistant serves `entity_picture` as a path on its own origin
 * (`/api/image/serve/<id>/512x512`), which the kiosk would otherwise request
 * from the Vite preview and render as a broken image. Absolute, `data:` and
 * `blob:` URLs are already loadable and pass through untouched.
 */
export function resolveHaAssetUrl(url: string | undefined): string | undefined {
	if (!url || url.trim() === "") return undefined;
	if (/^(?:https?:|data:|blob:)/i.test(url)) return url;
	const haUrl = readRuntimeConfig(
		typeof window !== "undefined" ? window.__AURORA_CONFIG__ : undefined,
	).haUrl;
	if (url.startsWith("/") && haUrl) return new URL(url, haUrl).toString();
	return url;
}
