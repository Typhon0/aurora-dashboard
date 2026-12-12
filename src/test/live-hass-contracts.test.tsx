import type { EntityName } from "@hakit/core";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuroraAlarmCard } from "@/components/aurora/AuroraAlarmCard";
import { AuroraBinarySensorCard } from "@/components/aurora/AuroraBinarySensorCard";
import { AuroraCalendarCard } from "@/components/aurora/AuroraCalendarCard";
import { AuroraCameraCard } from "@/components/aurora/AuroraCameraCard";
import { AuroraGaugeCard } from "@/components/aurora/AuroraGaugeCard";
import { AuroraNumberCard } from "@/components/aurora/AuroraNumberCard";
import { AuroraSelectCard } from "@/components/aurora/AuroraSelectCard";
import { AuroraSensorCard } from "@/components/aurora/AuroraSensorCard";
import { AuroraVacuumCard } from "@/components/aurora/AuroraVacuumCard";
import { setPerformanceMode } from "@/lib/performance-profile";
import { MemoizedGridCard } from "@/views/Dashboard";
import { cardFixtureConfig, demoEntities } from "./fixtures";
import { renderAurora } from "./utils/renderAurora";

const messageTypes = (spy: ReturnType<typeof vi.fn>) =>
	spy.mock.calls.map((call) =>
		String((call[0] as { type?: unknown } | undefined)?.type ?? ""),
	);

// The panel runs on RK3566 with the perf profile on; charts defer their canvas
// mount, which also keeps ECharts out of jsdom.
beforeAll(() => setPerformanceMode(true));
afterAll(() => setPerformanceMode(false));

describe("Home Assistant live contracts", () => {
	it("streams the weather forecast instead of a local mock", async () => {
		const onSubscribeMessage = vi.fn();

		renderAurora(
			<MemoizedGridCard
				config={cardFixtureConfig.weather}
				defaultWeatherEntityId="weather.home"
			/>,
			{ entities: demoEntities, onSubscribeMessage, resetEntities: true },
		);

		await waitFor(() =>
			expect(messageTypes(onSubscribeMessage)).toContain(
				"weather/subscribe_forecast",
			),
		);
		expect(onSubscribeMessage).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "weather/subscribe_forecast",
				entity_id: "weather.home",
				forecast_type: "daily",
			}),
			expect.any(Function),
		);

		expect(screen.getByText("Home Weather")).toBeInTheDocument();
		expect(screen.getAllByText("22°").length).toBeGreaterThan(0);
		// The daily strip only fills in when `forecast` came from the subscription.
		expect(screen.queryByText("No forecast available")).not.toBeInTheDocument();
	});

	it("contains a failing forecast stream inside the card boundary", async () => {
		const onSubscribeMessage = vi.fn(() =>
			Promise.reject(new Error("weather integration offline")),
		);

		renderAurora(
			<MemoizedGridCard
				config={{ ...cardFixtureConfig.weather, title: "Weather" }}
				defaultWeatherEntityId="weather.home"
			/>,
			{ entities: demoEntities, onSubscribeMessage, resetEntities: true },
		);

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("Weather");
	});

	it("loads calendar events through calendar.getEvents with returnResponse", async () => {
		const onCallService = vi.fn();

		renderAurora(
			<AuroraCalendarCard entity={"calendar.home" as EntityName} />,
			{ entities: demoEntities, onCallService, resetEntities: true },
		);

		expect(await screen.findByText("Team Standup")).toBeInTheDocument();
		expect(onCallService).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "calendar",
				service: "getEvents",
				returnResponse: true,
			}),
		);
	});

	it("shows an empty calendar state rather than fabricated events", async () => {
		renderAurora(
			<AuroraCalendarCard entity={"calendar.empty" as EntityName} />,
			{ entities: demoEntities, resetEntities: true },
		);

		expect(await screen.findByText("No upcoming events")).toBeInTheDocument();
	});

	it("falls back to the signed poster snapshot when no stream backend exists", async () => {
		const onSubscribeMessage = vi.fn();
		const onSendMessagePromise = vi.fn();

		renderAurora(
			<AuroraCameraCard entityId={"camera.front_door" as EntityName} />,
			{
				entities: demoEntities,
				onSubscribeMessage,
				onSendMessagePromise,
				resetEntities: true,
			},
		);

		const poster = await screen.findByAltText("Front Door");
		expect(poster.getAttribute("src")).toContain("poster.jpg");
		expect(onSendMessagePromise).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "camera/capabilities",
				entity_id: "camera.front_door",
			}),
		);
		expect(messageTypes(onSubscribeMessage)).not.toContain(
			"logbook/event_stream",
		);

		fireEvent.click(poster);

		expect(await screen.findByText("MJPEG / Snapshot")).toBeInTheDocument();
		await waitFor(() =>
			expect(messageTypes(onSubscribeMessage)).toContain(
				"logbook/event_stream",
			),
		);
	});

	it("defers Recorder history until the sensor inspector opens", async () => {
		const onSubscribeMessage = vi.fn();

		renderAurora(
			<AuroraSensorCard entityId={"sensor.temperature" as EntityName} />,
			{ entities: demoEntities, onSubscribeMessage, resetEntities: true },
		);

		expect(screen.getByText("Temperature")).toBeInTheDocument();
		expect(messageTypes(onSubscribeMessage)).not.toContain("history/stream");

		fireEvent.click(screen.getByText("Temperature"));

		await waitFor(() =>
			expect(messageTypes(onSubscribeMessage)).toContain("history/stream"),
		);
		expect(onSubscribeMessage).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "history/stream",
				entity_ids: ["sensor.temperature"],
			}),
			expect.any(Function),
		);
		await waitFor(() =>
			expect(screen.getAllByText("Avg").length).toBeGreaterThan(0),
		);
		// Loading settles once the Recorder payload is parsed into the chart.
		await waitFor(() =>
			expect(
				screen.queryByText("Loading Recorder history..."),
			).not.toBeInTheDocument(),
		);
		expect(
			screen.queryByText(/No recorded numeric values/),
		).not.toBeInTheDocument();
	});
});

const closedInspectorCards: Array<[string, () => ReactElement]> = [
	[
		"sensor",
		() => <AuroraSensorCard entityId={"sensor.temperature" as EntityName} />,
	],
	[
		"gauge",
		() => <AuroraGaugeCard entityId={"sensor.humidity" as EntityName} />,
	],
	[
		"number",
		() => <AuroraNumberCard entityId={"number.target" as EntityName} />,
	],
	[
		"binary_sensor",
		() => (
			<AuroraBinarySensorCard
				entityId={"binary_sensor.front_door" as EntityName}
			/>
		),
	],
	["select", () => <AuroraSelectCard entityId={"select.mode" as EntityName} />],
	[
		"alarm",
		() => (
			<AuroraAlarmCard entityId={"alarm_control_panel.home" as EntityName} />
		),
	],
	[
		"vacuum",
		() => <AuroraVacuumCard entityId={"vacuum.roborock" as EntityName} />,
	],
];

describe("RK3566 subscription budget", () => {
	it.each(closedInspectorCards)(
		"opens no Recorder or logbook stream for a closed %s card",
		(_name, createUi) => {
			const onSubscribeMessage = vi.fn();

			const { unmount } = renderAurora(createUi(), {
				entities: demoEntities,
				onSubscribeMessage,
				resetEntities: true,
			});
			const types = messageTypes(onSubscribeMessage);

			expect(types).not.toContain("history/stream");
			expect(types).not.toContain("logbook/event_stream");
			unmount();
		},
	);
});
