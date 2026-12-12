import { describe, expect, it } from "vitest";

// Read through Vite instead of node:fs: the app tsconfig only loads the
// browser and vitest globals, so node builtins would fail `pnpm typecheck`.
const pages = import.meta.glob("../../index.html", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;

describe("index.html", () => {
	it("is branded, not the Vite starter", () => {
		const html = Object.values(pages)[0] ?? "";
		expect(html).toContain("<title>Aurora Dashboard</title>");
		expect(html).toContain('href="/aurora.svg"');
		expect(html).not.toContain("vite.svg");
	});
});
