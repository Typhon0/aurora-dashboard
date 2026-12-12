import { describe, expect, it } from "vitest";
import { loadChecklist, toggleChecklist } from "@/lib/pickupChecklist";

const fakeStorage = () => {
	const map = new Map<string, string>();
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
	};
};

describe("pickup checklist", () => {
	it("remembers a checked pickup", () => {
		const storage = fakeStorage();
		toggleChecklist(storage, "calendar.home", "p1");
		expect(loadChecklist(storage, "calendar.home")).toEqual(["p1"]);
	});

	it("unchecks, and keeps calendars separate", () => {
		const storage = fakeStorage();
		toggleChecklist(storage, "calendar.home", "p1");
		toggleChecklist(storage, "calendar.home", "p1");
		expect(loadChecklist(storage, "calendar.home")).toEqual([]);
		toggleChecklist(storage, "calendar.work", "p2");
		expect(loadChecklist(storage, "calendar.home")).toEqual([]);
	});

	it("survives corrupt storage", () => {
		const storage = fakeStorage();
		storage.setItem("aurora-garbage-checklist-v1", "{nope");
		expect(loadChecklist(storage, "calendar.home")).toEqual([]);
	});
});
