import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv } from "vite";

const analyzeBundle = process.env.ANALYZE === "1";

export default defineConfig({
	plugins: [
		{
			// Same file name the container writes at startup, so App.tsx has one
			// code path in dev and prod and no token is inlined at build time.
			name: "aurora-dev-runtime-config",
			apply: "serve",
			configureServer(server) {
				server.middlewares.use("/config.js", (_req, res) => {
					const env = loadEnv(server.config.mode, process.cwd(), "");
					res.setHeader("Content-Type", "application/javascript");
					res.end(
						`window.__AURORA_CONFIG__ = ${JSON.stringify({
							haUrl: env.VITE_HA_URL ?? "",
							haToken: env.VITE_HA_TOKEN ?? "",
						})};`,
					);
				});
			},
		},
		react(),
		tailwindcss(),
		...(analyzeBundle
			? [
					visualizer({
						filename: ".vite-inspect/stats.html",
						open: false,
						gzipSize: true,
						brotliSize: true,
					}),
				]
			: []),
	],

	resolve: {
		alias: [
			// @hakit/core imports named helpers from CJS lodash, which defeats tree-shaking.
			{ find: /^lodash$/, replacement: "lodash-es" },
			{ find: "@", replacement: path.resolve(__dirname, "./src") },
			{
				find: "@/components",
				replacement: path.resolve(__dirname, "./src/components"),
			},
			{ find: "@/hooks", replacement: path.resolve(__dirname, "./src/hooks") },
			{
				find: "@/stores",
				replacement: path.resolve(__dirname, "./src/stores"),
			},
			{ find: "@/types", replacement: path.resolve(__dirname, "./src/types") },
			{ find: "@/lib", replacement: path.resolve(__dirname, "./src/lib") },
		],
	},

	build: {
		rolldownOptions: {
			output: {
				// Keep long-lived vendors in their own cacheable chunks.
				// `three` is intentionally absent: split on the dynamic import boundary.
				codeSplitting: {
					groups: [
						{
							name: "react",
							test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
						},
						{
							name: "echarts",
							test: /[\\/]node_modules[\\/](echarts|zrender)[\\/]/,
						},
					],
				},
			},
		},
	},

	server: {
		host: "0.0.0.0",
		port: 3500,
		open: true,
		strictPort: true,
	},

	preview: {
		host: "0.0.0.0",
		port: 3500,
		strictPort: true,
	},
});
