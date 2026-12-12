import { readdirSync } from "node:fs";
import { join } from "node:path";

const assetsDir = join(process.cwd(), "dist", "assets");
const demoChunkPrefixes = ["DemoDashboard-", "HassConnectFake-"];

const leaked = readdirSync(assetsDir).filter((name) =>
	demoChunkPrefixes.some((prefix) => name.startsWith(prefix)),
);

if (leaked.length > 0) {
	console.error(
		[
			"Demo code leaked into the production bundle:",
			...leaked.map((name) => `  dist/assets/${name}`),
			"The demo must be built from demo.html, not imported by App.tsx.",
		].join("\n"),
	);
	process.exit(1);
}

console.log("No demo chunks in dist/assets.");
