import {
	Bot,
	Car,
	Dog,
	DoorClosed,
	DoorOpen,
	Flower2,
	Lamp,
	Lightbulb,
	type LucideIcon,
	Refrigerator,
	Shield,
	Shirt,
	Snowflake,
	Sofa,
	Speaker,
	Thermometer,
	Tv,
	Warehouse,
	WashingMachine,
} from "lucide-react";
import { describe, expect, it } from "vitest";
import {
	AppleTvIcon,
	entityIcon,
	HomePodIcon,
	iconFromAttribute,
	RadiatorIcon,
	SpotifyIcon,
	TeslaIcon,
} from "@/lib/entityIcon";

describe("iconFromAttribute", () => {
	it("places the icons Home Assistant stores on entities", () => {
		const cases: [string, LucideIcon][] = [
			["mdi:sofa-outline", Sofa],
			["mdi:wardrobe-outline", Shirt],
			["mdi:washing-machine", WashingMachine],
			["mdi:fridge-outline", Refrigerator],
			["mdi:garage-variant", Warehouse],
			["mdi:door-closed", DoorClosed],
			["mdi:door-open", DoorOpen],
			["mdi:ceiling-light-outline", Lightbulb],
			["mdi:floor-lamp", Lamp],
			["mdi:thermostat", Thermometer],
			["mdi:snowflake", Snowflake],
			["mdi:television-classic", Tv],
			["mdi:speaker-wireless", Speaker],
			["mdi:car-electric", Car],
			["mdi:shield-home", Shield],
			["mdi:flower-tulip", Flower2],
			["mdi:dog-side", Dog],
			["mdi:robot-vacuum", Bot],
			["ph:television", Tv],
			["mdi:radiator", RadiatorIcon],
			["mdi:spotify", SpotifyIcon],
			["mdi:apple-tv", AppleTvIcon],
			["mdi:homepod", HomePodIcon],
			["mdi:tesla", TeslaIcon],
		];
		for (const [icon, expected] of cases) {
			expect(iconFromAttribute(icon), icon).toBe(expected);
		}
	});

	it("reads whole tokens, not substrings", () => {
		expect(iconFromAttribute("mdi:carbon-monoxide")).toBeNull();
		expect(iconFromAttribute("mdi:car-parking")).toBe(Car);
	});

	it("keeps an appliance glyph ahead of the generic heating one", () => {
		expect(iconFromAttribute("mdi:radiator-disabled")).toBe(RadiatorIcon);
		expect(iconFromAttribute("mdi:home-pod")).toBe(HomePodIcon);
		expect(iconFromAttribute("mdi:apple")).toBeNull();
	});

	it("returns null for anything it cannot place", () => {
		expect(iconFromAttribute("mdi:totally-made-up")).toBeNull();
		expect(iconFromAttribute("mdi:")).toBeNull();
	});
});

describe("entityIcon with an entity icon", () => {
	it("prefers the entity icon over the device class and the domain", () => {
		expect(entityIcon("sensor.t", "temperature", "mdi:sofa")).toBe(Sofa);
		expect(entityIcon("light.x", undefined, "mdi:sofa")).toBe(Sofa);
	});

	it("falls back to the app a media player belongs to", () => {
		expect(entityIcon("media_player.salon_spotify")).toBe(SpotifyIcon);
		expect(entityIcon("media_player.apple_tv")).toBe(AppleTvIcon);
		expect(entityIcon("media_player.salon_homepod")).toBe(HomePodIcon);
	});

	it("keeps the device class, then the domain, as the fallback", () => {
		expect(entityIcon("sensor.t", "temperature", "mdi:zzz-unknown")).toBe(
			Thermometer,
		);
		expect(entityIcon("light.x", undefined, "mdi:zzz-unknown")).toBe(Lightbulb);
	});

	it("ignores an icon that is missing or not a name", () => {
		for (const missing of [undefined, null, "", "   ", 42, {}, "mdi:"]) {
			expect(entityIcon("light.x", undefined, missing)).toBe(Lightbulb);
		}
	});
});
