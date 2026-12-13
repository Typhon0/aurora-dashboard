import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddCardDialog } from "@/components/aurora/AddCardDialog";
import { CARD_REGISTRY, type CardConfig } from "@/lib/cardRegistry";
import { MemoizedGridCard, sameGridCardProps } from "@/views/Dashboard";
import { cardFixtureConfig, demoEntities } from "./fixtures";
import { renderAurora } from "./utils/renderAurora";

const EXPECTED_TILE_TYPES = [
	"actions",
	"alarm",
	"area",
	"binary_sensor",
	"button",
	"calendar",
	"camera",
	"car",
	"climate",
	"cover",
	"entities",
	"family",
	"fan",
	"garbage_collection",
	"gauge",
	"light",
	"lock",
	"media_player",
	"number",
	"picture",
	"scene",
	"select",
	"sensor",
	"status_list",
	"switch",
	"time",
	"timer",
	"trigger",
	"vacuum",
	"weather",
];

const renderAddCardDialog = () => {
	const onAddCard = vi.fn();
	const onOpenChange = vi.fn();
	renderAurora(
		<AddCardDialog open onOpenChange={onOpenChange} onAddCard={onAddCard} />,
		{ entities: demoEntities, resetEntities: true },
	);
	return { onAddCard, onOpenChange };
};

describe("card registry coverage", () => {
	it("registers every dashboard tile type exactly once", () => {
		const types = CARD_REGISTRY.map((entry) => entry.type);

		expect(types).toHaveLength(EXPECTED_TILE_TYPES.length);
		expect(new Set(types).size).toBe(types.length);
		expect([...types].sort()).toEqual([...EXPECTED_TILE_TYPES].sort());
		expect(Object.keys(cardFixtureConfig).sort()).toEqual([...types].sort());
	});

	it.each(CARD_REGISTRY.map((entry) => [entry.type] as const))(
		"renders the %s card through MemoizedGridCard",
		(type) => {
			const { container, unmount } = renderAurora(
				<MemoizedGridCard
					config={cardFixtureConfig[type]}
					defaultWeatherEntityId="weather.home"
				/>,
				{ entities: demoEntities, resetEntities: true },
			);

			// A missing `switch` branch returns null from MemoizedGridCard.
			expect(container.innerHTML).not.toBe("");
			unmount();
		},
	);
});

describe("grid card memoisation", () => {
	const room: CardConfig = {
		id: "area-salon",
		type: "area",
		entityId: "light.salon",
		entityIds: ["light.salon", "sensor.salon_temperature"],
		title: "Salon",
		subtitle: "Ambiance & chauffage",
		size: "tall",
	};

	const rerenders = (next: CardConfig) =>
		!sameGridCardProps({ config: room }, { config: next });

	it("keeps a card that only changed identity", () => {
		expect(rerenders({ ...room })).toBe(false);
	});

	it("re-renders when the card size changes", () => {
		expect(rerenders({ ...room, size: "bigsquare" })).toBe(true);
	});

	it("re-renders when the room wiring changes", () => {
		expect(rerenders({ ...room, subtitle: "Lumière" })).toBe(true);
		expect(rerenders({ ...room, statusEntityId: "schedule.salon" })).toBe(true);
		expect(rerenders({ ...room, targetEntityId: "sensor.salon_temp" })).toBe(
			true,
		);
	});
});

describe("AddCardDialog flows", () => {
	it("offers every registered card type", () => {
		renderAddCardDialog();

		for (const entry of CARD_REGISTRY) {
			expect(screen.getByText(entry.label)).toBeInTheDocument();
		}
	});

	it("adds a single-entity card with the selected entity", () => {
		const { onAddCard, onOpenChange } = renderAddCardDialog();

		fireEvent.click(screen.getByText("Weather"));
		fireEvent.click(screen.getByText("weather.home"));

		expect(onAddCard).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "weather",
				entityId: "weather.home",
				size: "bigsquare",
			}),
		);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("adds a multi-entity card carrying every checked entity", () => {
		const { onAddCard } = renderAddCardDialog();

		fireEvent.click(screen.getByText("Entities List"));
		fireEvent.click(screen.getByText("Demo Switch"));
		fireEvent.click(screen.getByText("Living Room"));
		fireEvent.click(screen.getByRole("button", { name: "Add Card" }));

		expect(onAddCard).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "entities",
				entityId: "switch.demo",
				entityIds: ["switch.demo", "light.living_room"],
			}),
		);
	});

	it("lets a related-entity card skip its optional links", () => {
		const { onAddCard } = renderAddCardDialog();

		fireEvent.click(screen.getByText("Camera"));
		fireEvent.click(screen.getByText("camera.front_door"));
		fireEvent.click(screen.getByRole("button", { name: "Skip" }));

		expect(onAddCard).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "camera",
				entityId: "camera.front_door",
				relatedEntityIds: [],
				size: "bigsquare",
			}),
		);
	});

	it("adds a standalone card when the entity is optional", () => {
		const { onAddCard } = renderAddCardDialog();

		fireEvent.click(screen.getByText("Calendar"));
		fireEvent.click(screen.getByText("Add without linking an entity"));

		expect(onAddCard).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "calendar",
				entityId: "",
				size: "feature",
			}),
		);
	});
});
