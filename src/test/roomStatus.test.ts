import { describe, expect, it } from "vitest";
import { describeRoomStatus } from "@/lib/roomStatus";

describe("describeRoomStatus", () => {
	it("names the target and the schedule state", () => {
		expect(describeRoomStatus("on", "19", "°C")).toBe(
			"Consigne 19°C • planning actif",
		);
		expect(describeRoomStatus("off", "19", "°C")).toBe(
			"Consigne 19°C • planning éco",
		);
	});

	it("degrades gracefully", () => {
		expect(describeRoomStatus("on", "")).toBe("Planning actif");
		expect(describeRoomStatus("on", "unknown", "°C")).toBe("Planning actif");
		expect(describeRoomStatus("", "unavailable", "°C")).toBe("");
		expect(describeRoomStatus("", "21.5", "°C")).toBe("Consigne 21.5°C");
		expect(describeRoomStatus("", "", undefined)).toBe("");
	});
});
