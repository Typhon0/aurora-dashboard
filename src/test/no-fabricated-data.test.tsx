import { describe, expect, it } from "vitest";

// Canvas values are invisible to the DOM, so this pins the invariant at the
// source: no live card or view may invent values via Math.random.
const cardSources = import.meta.glob("../components/aurora/**/*.tsx", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;

describe("no fabricated data in live cards", () => {
	it("scans every top-level Aurora card", () => {
		expect(Object.keys(cardSources).length).toBeGreaterThan(20);
	});

	it("never calls Math.random from a card", () => {
		const offenders = Object.entries(cardSources)
			.filter(([, source]) => source.includes("Math.random"))
			.map(([file]) => file);
		expect(offenders).toEqual([]);
	});
});
