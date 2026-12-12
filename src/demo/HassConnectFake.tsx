import { useHass } from "@hakit/core";
import type {
	HassConfig,
	HassEntities,
	HassEntity,
} from "home-assistant-js-websocket";
import React, { type ReactNode, useEffect, useState } from "react";
import {
	createMockConnection,
	createMockHelpers,
} from "@/mocks/mockConnection";
import { createMockEntities } from "@/mocks/mockEntities";
import { useDemoEntityTicker } from "./hooks/useDemoEntityTicker";

// Minimal fake config (only what some helpers might touch)
// Very loose fake config. We intentionally only set fields referenced by the UI
// and coerce to HassConfig for typing purposes.
const fakeConfig = {
	location_name: "Aurora Demo",
	time_zone: "UTC",
	unit_system: {
		temperature: "°C",
		length: "m",
		mass: "kg",
		pressure: "Pa",
		volume: "L",
		wind_speed: "m/s",
	},
	language: "en",
	latitude: 0,
	longitude: 0,
	elevation: 0,
	radius: 100,
	currency: "USD",
	country: "US",
	version: "demo",
	config_dir: "/config",
	components: [],
	services: {},
	time_format: 24,
	state: "RUNNING",
	whitelist_external_dirs: [],
	allowlist_external_dirs: [],
	allowlist_external_urls: [],
	internal_url: "http://demo.internal",
	external_url: "http://demo.external",
	media_dirs: {},
	safe_mode: false,
	debug: false,
	recycle: false,
	development: false,
	version_core: "demo",
	version_supervisor: "demo",
} as unknown as HassConfig;

// Build HassEntities from our mock entities
function buildEntities(): HassEntities {
	const mocks = createMockEntities();
	const entries: [string, HassEntity][] = Object.values(mocks).map((m) => [
		m.entity_id,
		{
			entity_id: m.entity_id,
			state: m.state,
			attributes: m.attributes as HassEntity["attributes"],
			last_changed: m.last_changed,
			last_updated: m.last_updated,
			context: { id: "", user_id: null, parent_id: null },
		} as HassEntity,
	]);
	return Object.fromEntries(entries) as HassEntities;
}

// Seed the store from the provider, not at import time: this module used to run
// this at module scope, which polluted the shared @hakit store (and flagged it
// ready with mock entities) in production builds, where the real dashboard then
// looked up entities that only exist in Home Assistant.
function seedFakeStore() {
	const state = useHass.getState();
	useHass.setState({
		entities: { ...state.entities, ...buildEntities() },
		config: fakeConfig,
		connection: createMockConnection({ hassUrl: "http://demo.internal" }),
		ready: true,
		helpers: createMockHelpers(state.helpers, {
			hassUrl: "http://demo.internal",
			applyService: (args) =>
				applyService(args.domain, args.service, args.target, args.serviceData),
		}),
	});
}

// Basic domain service simulation
function applyService(
	domain: string,
	service: string,
	target?: string | string[],
	serviceData?: Record<string, unknown>,
) {
	if (!target) return;
	const id = Array.isArray(target) ? target[0] : target;
	const s = useHass.getState();
	const ent = s.entities[id];
	if (!ent) return;
	const now = new Date().toISOString();
	let next = ent;
	switch (domain) {
		case "light": {
			if (service === "toggle") {
				next = {
					...ent,
					state: ent.state === "on" ? "off" : "on",
					attributes: {
						...ent.attributes,
						brightness: ent.state === "on" ? 0 : 200,
						...(serviceData || {}),
					},
					last_changed: now,
					last_updated: now,
				};
			} else if (service === "turn_on") {
				next = {
					...ent,
					state: "on",
					attributes: { ...ent.attributes, ...(serviceData || {}) },
					last_changed: now,
					last_updated: now,
				};
			} else if (service === "turn_off") {
				next = {
					...ent,
					state: "off",
					last_changed: now,
					last_updated: now,
				};
			}
			break;
		}
		case "switch": {
			if (["toggle", "turn_on", "turn_off"].includes(service)) {
				const on =
					service === "toggle" ? ent.state !== "on" : service !== "turn_off";
				next = {
					...ent,
					state: on ? "on" : "off",
					last_changed: now,
					last_updated: now,
				};
			}
			break;
		}
		case "scene": {
			next = { ...ent, last_changed: now, last_updated: now };
			break;
		}
		case "media_player": {
			if (service === "play")
				next = { ...ent, state: "playing", last_updated: now };
			if (service === "pause")
				next = { ...ent, state: "paused", last_updated: now };
			break;
		}
		case "alarm_control_panel": {
			const modeMap: Record<string, string> = {
				alarm_arm_home: "armed_home",
				alarmArmHome: "armed_home",
				alarm_arm_away: "armed_away",
				alarmArmAway: "armed_away",
				alarm_arm_night: "armed_night",
				alarmArmNight: "armed_night",
				alarm_disarm: "disarmed",
				alarmDisarm: "disarmed",
			};
			if (modeMap[service]) {
				next = {
					...ent,
					state: modeMap[service],
					last_changed: now,
					last_updated: now,
				};
			}
			break;
		}
		case "lock": {
			const nextLock =
				service === "lock"
					? "locked"
					: service === "unlock"
						? "unlocked"
						: ent.state;
			next = { ...ent, state: nextLock, last_changed: now, last_updated: now };
			break;
		}
		case "vacuum": {
			if (service === "start") {
				next = {
					...ent,
					state: "cleaning",
					last_changed: now,
					last_updated: now,
				};
			} else if (service === "pause") {
				next = {
					...ent,
					state: "paused",
					last_changed: now,
					last_updated: now,
				};
			} else if (service === "stop") {
				next = { ...ent, state: "idle", last_changed: now, last_updated: now };
			} else if (service === "return_to_base" || service === "returnToBase") {
				next = {
					...ent,
					state: "returning",
					last_changed: now,
					last_updated: now,
				};
			} else if (service === "set_fan_speed" || service === "setFanSpeed") {
				next = {
					...ent,
					attributes: { ...ent.attributes, ...(serviceData || {}) },
					last_updated: now,
				};
			}
			break;
		}
		default:
			break;
	}
	useHass.setState((prev) => ({
		...prev,
		entities: {
			...prev.entities,
			[id]: next,
		},
	}));
}

export interface HassConnectFakeProps {
	children: ReactNode;
	hassUrl?: string; // kept for API parity
	fallback?: ReactNode;
}

export const HassConnectFake: React.FC<HassConnectFakeProps> = ({
	children,
	fallback,
}) => {
	// Seed once, after mount, so importing this module has no side effect.
	const [seeded, setSeeded] = useState(false);
	useEffect(() => {
		seedFakeStore();
		setSeeded(true);
	}, []);

	// Demo ticking updates (temperature, time, pressure)
	useDemoEntityTicker({
		temperatureTickMs: 2000,
		timeTickMs: 2000,
		pressureTickMs: 2000,
	});

	// In v6, the zustand store is populated at module load time.
	// No context provider needed - hooks like useEntity/useService read from useHass directly.
	return <>{seeded ? children : (fallback ?? null)}</>;
};
