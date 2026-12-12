import React from "react";
import ReactDOM from "react-dom/client";
import "../index.css";
import { AuroraToaster } from "../components/providers/AuroraToaster";
import { ThemeProvider } from "../components/providers/ThemeProvider";
import { initPerformanceProfile } from "../lib/performance-profile";
import { DemoDashboard } from "../views/DemoDashboard";
import { HassConnectFake } from "./HassConnectFake";

// Resolve before the first paint so the demo never flashes blurred glass.
initPerformanceProfile();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element in demo.html");

ReactDOM.createRoot(root).render(
	<React.StrictMode>
		<ThemeProvider defaultTheme="dark">
			<HassConnectFake>
				<DemoDashboard />
			</HassConnectFake>
			<AuroraToaster />
		</ThemeProvider>
	</React.StrictMode>,
);
