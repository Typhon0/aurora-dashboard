import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
	DOMAIN_CARD_MAP,
	RoomEntityCell,
	resolveDomainCard,
} from "@/lib/domainCards";
import { renderAurora } from "./utils/renderAurora";

const renders = vi.hoisted(() => ({ light: 0 }));

vi.mock("@/components/aurora/AuroraLightCard", () => ({
	AuroraLightCard: () => {
		renders.light += 1;
		return <div>light card</div>;
	},
}));

vi.mock("@/components/aurora/AuroraClimateCard", () => ({
	AuroraClimateCard: () => {
		throw new Error("climate exploded");
	},
}));

const MAPPED_DOMAINS = [
	"binary_sensor",
	"climate",
	"cover",
	"fan",
	"light",
	"lock",
	"media_player",
	"number",
	"scene",
	"script",
	"select",
	"sensor",
	"switch",
	"timer",
	"vacuum",
];

function Harness() {
	const [tick, setTick] = useState(0);
	return (
		<div>
			<button type="button" onClick={() => setTick((value) => value + 1)}>
				tick {tick}
			</button>
			<RoomEntityCell entityId={"light.lamp" as never} />
		</div>
	);
}

describe("domain card map", () => {
	it("maps every domain that has a card and nothing else", () => {
		expect(Object.keys(DOMAIN_CARD_MAP).sort()).toEqual(MAPPED_DOMAINS);
	});

	it("resolves a card for a mapped domain", () => {
		for (const domain of MAPPED_DOMAINS) {
			expect(resolveDomainCard(`${domain}.sample` as never)).not.toBeNull();
		}
	});

	it("leaves the tile fallback for domains with no card", () => {
		expect(resolveDomainCard("person.emma" as never)).toBeNull();
		expect(resolveDomainCard("water_heater.boiler" as never)).toBeNull();
		expect(resolveDomainCard("input_boolean.flag" as never)).toBeNull();
	});
});

describe("room entity cell", () => {
	it("renders nothing when the entity does not exist", () => {
		renderAurora(<RoomEntityCell entityId={"light.missing" as never} />, {
			resetEntities: true,
		});

		expect(screen.queryByText("light card")).toBeNull();
	});

	it("renders the domain card for the entity's domain", () => {
		renderAurora(<RoomEntityCell entityId={"light.lamp" as never} />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "light.lamp",
					state: "on",
					attributes: { friendly_name: "Lamp" },
				},
			],
		});

		expect(screen.getByText("light card")).toBeInTheDocument();
	});

	it("falls back to the room tile for a person", () => {
		renderAurora(<RoomEntityCell entityId={"person.emma" as never} />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "person.emma",
					state: "home",
					attributes: { friendly_name: "Emma", entity_picture: "/emma.jpg" },
				},
			],
		});

		expect(screen.getByRole("img", { name: "Emma" })).toHaveAttribute(
			"src",
			"/emma.jpg",
		);
	});

	it("isolates a card that throws to its own cell", () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});

		renderAurora(<RoomEntityCell entityId={"climate.salon" as never} />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "climate.salon",
					state: "heat",
					attributes: { friendly_name: "Radiateur" },
				},
			],
		});

		expect(screen.getByRole("alert")).toHaveTextContent("climate.salon");
		consoleError.mockRestore();
	});

	it("does not re-render a cell when its parent re-renders", () => {
		renders.light = 0;

		renderAurora(<Harness />, {
			resetEntities: true,
			entities: [
				{
					entity_id: "light.lamp",
					state: "on",
					attributes: { friendly_name: "Lamp" },
				},
			],
		});

		const mounted = renders.light;
		expect(mounted).toBeGreaterThan(0);

		fireEvent.click(screen.getByRole("button", { name: /tick/ }));
		fireEvent.click(screen.getByRole("button", { name: /tick/ }));

		expect(renders.light).toBe(mounted);
	});
});
