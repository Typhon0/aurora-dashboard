import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraCalendarCard } from "../components/aurora/AuroraCalendarCard";
import { renderAurora } from "./utils/renderAurora";

describe("AuroraCalendarCard month isolation", () => {
	it("keeps tile upcoming events intact when browsing another month in the modal", async () => {
		const todayIso = new Date().toISOString();

		renderAurora(<AuroraCalendarCard entityId="calendar.home" />, {
			entities: [
				{
					entity_id: "calendar.home",
					state: "on",
					attributes: { friendly_name: "Home Calendar" },
				},
			],
			onCallService: async ({ serviceData }) => {
				const start = String(
					(serviceData as { start_date_time?: string })?.start_date_time ?? "",
				);
				const currentMonthPrefix = todayIso.slice(0, 7);
				if (start.startsWith(currentMonthPrefix)) {
					return {
						response: {
							"calendar.home": {
								events: [{ summary: "Today Standup", start: todayIso }],
							},
						},
					};
				}
				return {
					response: {
						"calendar.home": {
							events: [{ summary: "Other Month Event", start }],
						},
					},
				};
			},
		});

		await screen.findByText("Today Standup");

		// Open modal and click Next Month button inside DayPicker
		fireEvent.click(screen.getByText("Today Standup"));
		const nextMonthBtn = await screen.findByRole("button", {
			name: /next month/i,
		});
		fireEvent.click(nextMonthBtn);

		// Tile preview still shows Today Standup
		expect(screen.getAllByText("Today Standup").length).toBeGreaterThanOrEqual(
			1,
		);
	});
});
