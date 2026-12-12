import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuroraWeatherCard } from "@/components/aurora/AuroraWeatherCard";
import { buildForecastStrips } from "@/lib/weather";
import { renderAurora } from "./utils/renderAurora";

const hourly = Array.from({ length: 6 }, (_, index) => ({
	datetime: `2026-12-12T${String(12 + index).padStart(2, "0")}:00:00+01:00`,
	temperature: 4 + index * 0.4,
	condition: index === 3 ? "rainy" : "partlycloudy",
}));

const daily = [
	{ datetime: "2026-12-12T12:00:00+01:00", temperature: 5, templow: 2 },
	{ datetime: "2026-12-13T12:00:00+01:00", temperature: 9, templow: 3 },
	{ datetime: "2026-12-14T12:00:00+01:00", temperature: 7, templow: 6 },
	{ datetime: "2026-12-15T12:00:00+01:00", temperature: 8, templow: 7 },
];

describe("forecast strips", () => {
	it("keeps six hours and the three days after today", () => {
		const hours = buildForecastStrips(hourly).hourly;
		expect(hours).toHaveLength(6);
		expect(hours[0].label).toBe("Now");
		expect(hours[1].label).toMatch(/^\d{2}h$/);
		expect(hours[1].primary).toBe("4°");
		expect(hours[0].icon).not.toBe(hours[3].icon);

		const days = buildForecastStrips(daily).daily;
		expect(days).toHaveLength(3);
		expect(days[0].label).toMatch(/^[A-Z][a-z]{2}$/);
		expect(days[0].primary).toBe("9°");
		expect(days[0].secondary).toBe("3°");
	});

	it("returns nothing when there is no forecast", () => {
		expect(buildForecastStrips([])).toEqual({ hourly: [], daily: [] });
	});
});

const weatherEntity = {
	entity_id: "weather.home",
	state: "partlycloudy",
	attributes: {
		friendly_name: "Maison",
		temperature: 3,
		humidity: 89,
		wind_speed: 12.6,
		supported_features: 3,
		sunrise: "2026-12-12T08:33:00+01:00",
		sunset: "2026-12-12T16:33:00+01:00",
	},
};

describe("weather panel", () => {
	it("shows the sun times and the hourly strip", () => {
		renderAurora(<AuroraWeatherCard entityId={"weather.home" as never} />, {
			resetEntities: true,
			entities: [weatherEntity],
		});

		const rise = new Date("2026-12-12T08:33:00+01:00").toLocaleTimeString(
			"fr-FR",
			{ hour: "2-digit", minute: "2-digit" },
		);
		const set = new Date("2026-12-12T16:33:00+01:00").toLocaleTimeString(
			"fr-FR",
			{ hour: "2-digit", minute: "2-digit" },
		);

		expect(screen.getByText(rise)).toBeInTheDocument();
		expect(screen.getByText(set)).toBeInTheDocument();
		expect(screen.getByText("Now")).toBeInTheDocument();
	});

	it("omits the sun times when Home Assistant has none", () => {
		const attributes: Record<string, unknown> = { ...weatherEntity.attributes };
		delete attributes.sunrise;
		delete attributes.sunset;

		renderAurora(<AuroraWeatherCard entityId={"weather.home" as never} />, {
			resetEntities: true,
			entities: [{ ...weatherEntity, attributes }],
		});

		const rise = new Date("2026-12-12T08:33:00+01:00").toLocaleTimeString(
			"fr-FR",
			{ hour: "2-digit", minute: "2-digit" },
		);
		expect(screen.queryByText(rise)).toBeNull();
	});
});
