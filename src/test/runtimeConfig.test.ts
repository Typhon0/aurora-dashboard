import { describe, expect, it } from "vitest";
import { describeMissingConfig, readRuntimeConfig } from "@/lib/runtimeConfig";

describe("readRuntimeConfig", () => {
	it("reads the injected config", () => {
		expect(
			readRuntimeConfig({ haUrl: "http://ha.local", haToken: "t" }),
		).toEqual({ haUrl: "http://ha.local", haToken: "t" });
	});

	it("returns empty strings when nothing was injected", () => {
		expect(readRuntimeConfig(undefined)).toEqual({ haUrl: "", haToken: "" });
		expect(readRuntimeConfig({ haToken: "" })).toEqual({
			haUrl: "",
			haToken: "",
		});
	});
});

describe("describeMissingConfig", () => {
	it("names the missing piece", () => {
		expect(describeMissingConfig({ haUrl: "", haToken: "" })).toBe(
			"Home Assistant URL is not configured",
		);
		expect(
			describeMissingConfig({ haUrl: "http://ha.local", haToken: "" }),
		).toBe("Home Assistant token is not configured");
		expect(
			describeMissingConfig({ haUrl: "http://ha.local", haToken: "t" }),
		).toBeNull();
	});
});
