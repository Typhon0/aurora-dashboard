import { describe, expect, it } from "vitest";
import { greetingFor } from "@/lib/greeting";

const at = (hour: number) => new Date(2026, 11, 12, hour, 9);

describe("greetingFor", () => {
	it("follows the time of day", () => {
		expect(greetingFor(at(2))).toBe("Good Night");
		expect(greetingFor(at(6))).toBe("Good Morning");
		expect(greetingFor(at(11))).toBe("Good Morning");
		expect(greetingFor(at(14))).toBe("Good Afternoon");
		expect(greetingFor(at(19))).toBe("Good Evening");
		expect(greetingFor(at(23))).toBe("Good Evening");
	});
});
