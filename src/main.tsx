import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { initPerformanceProfile } from "./lib/performance-profile";

// Resolve before the first paint so the kiosk never flashes blurred glass.
initPerformanceProfile();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element in index.html");

ReactDOM.createRoot(root).render(
	<React.StrictMode>
		<App />
	</React.StrictMode>,
);
