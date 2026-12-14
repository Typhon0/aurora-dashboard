import { type HassStore, useHass } from "@hakit/core";
import type { Connection, HassEntity } from "home-assistant-js-websocket";

export interface MockCalendarEventItem {
	summary: string;
	start: string;
	end: string;
	location?: string;
	description?: string;
}

export interface MockConnectionOptions {
	hassUrl?: string;
	onSubscribeMessage?: (
		params: Record<string, unknown>,
		callback: (result: unknown) => void,
	) => unknown | undefined;
	onSendMessagePromise?: (message: Record<string, unknown>) => unknown;
	onCallService?: (args: {
		domain: string;
		service: string;
		target?: string | string[];
		serviceData?: Record<string, unknown>;
		returnResponse?: boolean;
	}) => unknown;
}

const FORECAST_CONDITIONS = [
	"sunny",
	"partlycloudy",
	"cloudy",
	"rainy",
	"clear-night",
] as const;

export function buildMockWeatherForecast(
	entityId: string,
	forecastType: "daily" | "hourly" | "twice_daily" = "daily",
) {
	const entity = useHass.getState().entities?.[entityId] as
		| HassEntity
		| undefined;
	const baseTemp =
		typeof entity?.attributes?.temperature === "number"
			? entity.attributes.temperature
			: 22;
	const now = Date.now();
	const count = forecastType === "hourly" ? 12 : 7;
	const stepMs =
		forecastType === "hourly"
			? 3600_000
			: forecastType === "twice_daily"
				? 12 * 3600_000
				: 24 * 3600_000;

	const forecast = Array.from({ length: count }, (_, idx) => {
		const dt = new Date(now + (idx + 1) * stepMs);
		const delta = Math.round(Math.sin(idx * 0.8) * 3);
		const temp = Math.round((baseTemp + delta) * 10) / 10;
		const cond =
			idx === 0 && typeof entity?.state === "string" && entity.state
				? entity.state
				: FORECAST_CONDITIONS[idx % FORECAST_CONDITIONS.length];
		return {
			datetime: dt.toISOString(),
			condition: cond,
			temperature: temp,
			templow: forecastType === "daily" ? Math.round(temp - 6) : undefined,
			wind_speed: 10 + (idx % 6),
			humidity: 50 + (idx % 4) * 5,
			precipitation: cond.includes("rain") ? 2.4 : 0,
			precipitation_probability: cond.includes("rain") ? 70 : 15,
		};
	});

	return {
		type: forecastType,
		forecast,
	};
}

export function buildMockHistoryStates(entityId: string, hoursToShow = 24) {
	const entity = useHass.getState().entities?.[entityId] as
		| HassEntity
		| undefined;
	const nowSec = Math.floor(Date.now() / 1000);
	const clampedHours = Math.max(1, hoursToShow);
	const points = clampedHours <= 24 ? 24 : 28;
	const stepSec = Math.floor((clampedHours * 3600) / points);
	const rawState = entity?.state ?? "0";
	const numState = Number(rawState);
	const isNumeric = rawState !== "" && !Number.isNaN(numState);
	const baseAttrs = (entity?.attributes ?? {}) as Record<string, unknown>;

	if (isNumeric) {
		const volatility = Math.max(0.5, Math.abs(numState) * 0.08);
		const states = Array.from({ length: points }, (_, idx) => {
			const ts = nowSec - (points - 1 - idx) * stepSec;
			const val =
				idx === points - 1
					? numState
					: Math.round((numState + Math.sin(idx * 0.7) * volatility) * 10) / 10;
			return {
				s: String(val),
				a: idx === 0 || idx === points - 1 ? baseAttrs : {},
				lc: ts,
				lu: ts,
			};
		});
		return { states: { [entityId]: states } };
	}

	// Non-numeric domains (binary_sensor, alarm_control_panel, select, lock, vacuum)
	const domain = entityId.split(".")[0];
	const options = Array.isArray(baseAttrs.options)
		? (baseAttrs.options as string[])
		: undefined;
	const states = Array.from({ length: 6 }, (_, idx) => {
		const ts = nowSec - (5 - idx) * Math.floor((clampedHours * 3600) / 6);
		let s = String(rawState);
		if (idx < 5) {
			if (
				domain === "binary_sensor" ||
				domain === "switch" ||
				domain === "light"
			) {
				s = idx % 2 === 0 ? "off" : "on";
			} else if (options && options.length > 0) {
				s = String(options[idx % options.length]);
			} else if (domain === "alarm_control_panel") {
				s = idx % 2 === 0 ? "armed_away" : "disarmed";
			}
		}
		return {
			s,
			a: idx === 0 || idx === 5 ? baseAttrs : {},
			lc: ts,
			lu: ts,
		};
	});

	return { states: { [entityId]: states } };
}

export function buildMockLogbookEvents(
	entityIds: string[],
	startTimeIso?: string,
	endTimeIso?: string,
) {
	const entities = useHass.getState().entities ?? {};
	const endMs = Math.min(
		Date.now(),
		endTimeIso ? new Date(endTimeIso).getTime() : Date.now(),
	);
	const startMs = startTimeIso
		? new Date(startTimeIso).getTime()
		: endMs - 24 * 3600_000;
	const spanSec = Math.max(3600, Math.floor((endMs - startMs) / 1000));
	const nowSec = Math.floor(endMs / 1000);

	const events = entityIds.flatMap((id) => {
		const ent = entities[id] as HassEntity | undefined;
		const friendlyName =
			(ent?.attributes?.friendly_name as string | undefined) || id;
		const domain = id.split(".")[0];
		const curState = String(ent?.state ?? "updated");
		const entries = [
			{
				state: domain === "alarm_control_panel" ? "armed_home" : curState,
				offset: 0.7,
			},
			{
				state: domain === "alarm_control_panel" ? "disarmed" : curState,
				offset: 0.35,
			},
			{ state: curState, offset: 0.05 },
		];
		return entries.map((entry) => ({
			when: nowSec - Math.floor(spanSec * entry.offset),
			name: friendlyName,
			entity_id: id,
			domain,
			state: entry.state,
			message: `changed to ${entry.state}`,
		}));
	});

	return {
		events: events.sort((a, b) => a.when - b.when),
	};
}

export function buildMockCalendarEvents(
	target: string | string[],
	startIso?: string,
): Record<string, { events: MockCalendarEventItem[] }> {
	const entities = useHass.getState().entities ?? {};
	const targets = Array.isArray(target) ? target : [target];
	const baseStart = startIso ? new Date(startIso) : new Date();
	const out: Record<string, { events: MockCalendarEventItem[] }> = {};

	for (const id of targets) {
		const ent = entities[id] as HassEntity | undefined;
		const attrEvents = ent?.attributes?.events;
		if (Array.isArray(attrEvents) && attrEvents.length > 0) {
			out[id] = {
				events: attrEvents.map((raw: Record<string, unknown>, idx: number) => {
					const startStr =
						typeof raw.start === "string"
							? raw.start
							: new Date(
									baseStart.getTime() + (idx + 1) * 3600_000,
								).toISOString();
					const endStr =
						typeof raw.end === "string"
							? raw.end
							: new Date(new Date(startStr).getTime() + 3600_000).toISOString();
					return {
						summary: String(raw.summary || `Event ${idx + 1}`),
						start: startStr,
						end: endStr,
						location:
							typeof raw.location === "string" ? raw.location : undefined,
						description:
							typeof raw.description === "string" ? raw.description : undefined,
					};
				}),
			};
		} else {
			out[id] = { events: [] };
		}
	}
	return out;
}

export function createMockConnection(
	options: MockConnectionOptions = {},
): Connection {
	const hassUrl = options.hassUrl ?? "http://demo.internal";
	const mockConnection = {
		options: {
			setupRetry: 0,
			auth: { data: { hassUrl } },
			createSocket: async () => ({}) as unknown as WebSocket,
		},
		commandId: 0,
		commands: new Map(),
		eventListeners: new Map(),
		close() {
			/* noop */
		},
		addEventListener() {
			/* noop */
		},
		removeEventListener() {
			/* noop */
		},
		sendMessage() {
			/* noop */
		},
		async subscribeEvents<EventType>(
			_callback: (ev: EventType) => void,
			_eventType?: string,
		): Promise<() => Promise<void>> {
			return async () => {};
		},
		async subscribeMessage<Result>(
			callback: (result: Result) => void,
			params?: Record<string, unknown>,
		): Promise<() => Promise<void>> {
			const msgType = typeof params?.type === "string" ? params.type : "";
			if (options.onSubscribeMessage) {
				const override = options.onSubscribeMessage(
					params ?? {},
					callback as (r: unknown) => void,
				);
				if (override instanceof Promise) {
					const resolved = await override;
					return typeof resolved === "function"
						? (resolved as () => Promise<void>)
						: async () => {};
				}
				if (override !== undefined) {
					callback(override as Result);
					return async () => {};
				}
			}

			if (msgType === "weather/subscribe_forecast") {
				const entityId = String(params?.entity_id ?? "");
				const forecastType =
					(params?.forecast_type as "daily" | "hourly" | "twice_daily") ||
					"daily";
				callback(buildMockWeatherForecast(entityId, forecastType) as Result);
			} else if (msgType === "history/stream") {
				const entityIds = Array.isArray(params?.entity_ids)
					? (params?.entity_ids as string[])
					: [];
				const startTime =
					typeof params?.start_time === "string"
						? new Date(params.start_time).getTime()
						: Date.now() - 24 * 3600_000;
				const hours = Math.max(1, (Date.now() - startTime) / 3600_000);
				const primary = entityIds[0];
				callback(
					(primary
						? buildMockHistoryStates(primary, hours)
						: { states: {} }) as Result,
				);
			} else if (msgType === "logbook/event_stream") {
				const entityIds = Array.isArray(params?.entity_ids)
					? (params?.entity_ids as string[])
					: [];
				callback(
					buildMockLogbookEvents(
						entityIds,
						typeof params?.start_time === "string"
							? params.start_time
							: undefined,
						typeof params?.end_time === "string" ? params.end_time : undefined,
					) as Result,
				);
			}

			return async () => {};
		},
		async sendMessagePromise<Result>(
			message: Record<string, unknown>,
		): Promise<Result> {
			if (options.onSendMessagePromise) {
				const override = await options.onSendMessagePromise(message);
				if (override !== undefined) {
					return override as Result;
				}
			}

			const type = typeof message.type === "string" ? message.type : "";
			// A demo or test home exposes no device registry: the pickers fall
			// back to the entities the store does hold.
			if (type === "config/device_registry/list") {
				return [] as Result;
			}
			if (type === "config/entity_registry/list_for_display") {
				return { entities: [] } as Result;
			}
			if (type === "config/area_registry/list") {
				return [] as Result;
			}
			if (type === "camera/capabilities") {
				return { frontend_stream_types: [] } as Result;
			}
			if (type === "camera/stream") {
				return { url: "" } as Result;
			}
			if (type === "auth/sign_path") {
				const rawPath = String(message.path ?? "");
				const proxyMatch = /^\/api\/camera_proxy\/([^?]+)/.exec(rawPath);
				if (proxyMatch) {
					const entityId = proxyMatch[1];
					const ent = useHass.getState().entities?.[entityId] as
						| HassEntity
						| undefined;
					const pic = ent?.attributes?.entity_picture;
					if (typeof pic === "string" && pic.length > 0) {
						return { path: pic } as Result;
					}
				}
				return { path: rawPath } as Result;
			}
			if (type === "get_config") {
				return useHass.getState().config as unknown as Result;
			}
			return undefined as Result;
		},
	};

	return mockConnection as unknown as Connection;
}

export function createMockHelpers(
	baseHelpers: HassStore["helpers"],
	options: {
		hassUrl?: string;
		applyService?: (args: {
			domain: string;
			service: string;
			target?: string | string[];
			serviceData?: Record<string, unknown>;
			returnResponse?: boolean;
		}) => unknown;
	} = {},
): HassStore["helpers"] {
	const hassUrl = options.hassUrl ?? "http://demo.internal";

	const callService = (async (args: {
		domain: string;
		service: string;
		target?: string | string[];
		serviceData?: Record<string, unknown>;
		returnResponse?: boolean;
	}) => {
		const customResult = await options.applyService?.(args);
		if (args.returnResponse) {
			if (customResult !== undefined) {
				return customResult;
			}
			if (
				args.domain === "calendar" &&
				(args.service === "getEvents" || args.service === "get_events")
			) {
				const target = args.target ?? [];
				const response = buildMockCalendarEvents(
					target,
					typeof args.serviceData?.start_date_time === "string"
						? args.serviceData.start_date_time
						: undefined,
				);
				return {
					context: { id: "mock-calendar", user_id: null, parent_id: null },
					response,
				};
			}
			return {
				context: { id: "mock", user_id: null, parent_id: null },
				response: {},
			};
		}
	}) as HassStore["helpers"]["callService"];

	const callApi = (async <T>(endpoint: string) => {
		if (endpoint.startsWith("/calendars/")) {
			const clean = endpoint.replace("/calendars/", "");
			const [entityId] = clean.split("?");
			const events = buildMockCalendarEvents(entityId)[entityId]?.events ?? [];
			return { data: events as unknown as T, status: "success" as const };
		}
		return { data: [] as unknown as T, status: "success" as const };
	}) as HassStore["helpers"]["callApi"];

	const joinHassUrl = (path: string) => {
		if (!path) return "";
		try {
			return new URL(path, hassUrl).toString();
		} catch {
			return path;
		}
	};

	return {
		...baseHelpers,
		callService,
		callApi,
		joinHassUrl,
	};
}
