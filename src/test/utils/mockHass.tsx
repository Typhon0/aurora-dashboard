import { useHass } from "@hakit/core";
import type {
	HassConfig,
	HassEntities,
	HassEntity,
} from "home-assistant-js-websocket";
import type { ReactNode } from "react";
import { useRef } from "react";
import {
	createMockConnection,
	createMockHelpers,
	type MockConnectionOptions,
} from "@/mocks/mockConnection";

export type MockEntityInit = Partial<HassEntity> & {
	entity_id: string;
	state?: string;
};

interface MockHassProviderProps {
	entities?: MockEntityInit[];
	children: ReactNode;
	onCallService?: MockConnectionOptions["onCallService"];
	onSubscribeMessage?: MockConnectionOptions["onSubscribeMessage"];
	onSendMessagePromise?: MockConnectionOptions["onSendMessagePromise"];
	resetEntities?: boolean;
}

function buildEntities(list: MockEntityInit[] = []): HassEntities {
	const now = new Date().toISOString();
	const out: Record<string, HassEntity> = {};
	for (const e of list) {
		out[e.entity_id] = {
			state: e.state ?? "off",
			attributes: e.attributes ?? {},
			last_changed: now,
			last_updated: now,
			context: { id: "", user_id: null, parent_id: null },
			...e,
		} as unknown as HassEntity;
	}
	return out as HassEntities;
}

export const MockHassProvider: React.FC<MockHassProviderProps> = ({
	entities = [],
	children,
	onCallService,
	onSubscribeMessage,
	onSendMessagePromise,
	resetEntities = false,
}) => {
	const seeded = useRef(false);
	const onCallServiceRef = useRef(onCallService);
	onCallServiceRef.current = onCallService;
	const onSubscribeMessageRef = useRef(onSubscribeMessage);
	onSubscribeMessageRef.current = onSubscribeMessage;
	const onSendMessagePromiseRef = useRef(onSendMessagePromise);
	onSendMessagePromiseRef.current = onSendMessagePromise;

	const applyService = (args: {
		domain: string;
		service: string;
		target?: string | string[];
		serviceData?: Record<string, unknown>;
		returnResponse?: boolean;
	}) => {
		const custom = onCallServiceRef.current?.(args);
		if (custom !== undefined) return custom;
		const id = Array.isArray(args.target) ? args.target?.[0] : args.target;
		if (!id) return;
		const st = useHass.getState();
		const ent = st.entities[id];
		if (!ent) return;
		const now = new Date().toISOString();
		let nextState = ent.state;
		switch (args.service) {
			case "toggle":
				nextState = ent.state === "on" ? "off" : "on";
				break;
			case "turn_on":
			case "turnOn":
				nextState = "on";
				break;
			case "turn_off":
			case "turnOff":
				nextState = "off";
				break;
		}
		if (nextState !== ent.state || args.serviceData) {
			useHass.setState((prev) => ({
				...prev,
				entities: {
					...prev.entities,
					[id]: {
						...ent,
						state: nextState,
						attributes: {
							...ent.attributes,
							...(args.serviceData ?? {}),
						},
						last_changed: nextState !== ent.state ? now : ent.last_changed,
						last_updated: now,
					},
				},
			}));
		}
	};

	if (!seeded.current) {
		const current = useHass.getState();
		const fakeConfig = {
			location_name: "Test",
			latitude: 0,
			longitude: 0,
			elevation: 0,
			radius: 1,
			time_zone: "UTC",
			components: [],
			config_dir: "/config",
			allowlist_external_dirs: [],
			allowlist_external_urls: [],
			version: "demo",
			state: "RUNNING",
			currency: "USD",
			country: "US",
			language: "en",
			unit_system: {
				temperature: "°C",
				pressure: "Pa",
				length: "m",
				mass: "kg",
				volume: "L",
				wind_speed: "m/s",
			},
			config_source: "storage",
			recovery_mode: false,
			safe_mode: false,
			external_url: null,
			internal_url: null,
		} as unknown as HassConfig;
		const mockConnection = createMockConnection({
			hassUrl: "http://demo.internal",
			onSubscribeMessage: (params, cb) =>
				onSubscribeMessageRef.current?.(params, cb),
			onSendMessagePromise: (msg) => onSendMessagePromiseRef.current?.(msg),
		});
		useHass.setState({
			entities: resetEntities
				? buildEntities(entities)
				: { ...current.entities, ...buildEntities(entities) },
			ready: true,
			config: (current.config ?? fakeConfig) as HassConfig,
			connection: mockConnection,
			helpers: createMockHelpers(current.helpers, {
				hassUrl: "http://demo.internal",
				applyService,
			}),
		});
		seeded.current = true;
	}

	return <>{children}</>;
};
