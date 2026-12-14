import { describe, expect, it } from "vitest";
import { greetingFor } from "@/lib/greeting";

const at = (hour: number) => new Date(2026, 11, 12, hour, 9);

describe("greetingFor", () => {
	it("says the hour in French", () => {
		expect(greetingFor(at(2))).toBe("Bonne nuit");
		expect(greetingFor(at(6))).toBe("Bonjour");
		expect(greetingFor(at(11))).toBe("Bonjour");
		expect(greetingFor(at(14))).toBe("Bon après-midi");
		expect(greetingFor(at(19))).toBe("Bonsoir");
		expect(greetingFor(at(23))).toBe("Bonsoir");
	});
});
