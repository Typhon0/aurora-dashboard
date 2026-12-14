import { useHass } from "@hakit/core";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddCardDialog } from "@/components/aurora/AddCardDialog";
import { CARD_REGISTRY, type CardConfig } from "@/lib/cardRegistry";
import { MemoizedGridCard, sameGridCardProps } from "@/views/Dashboard";
import { cardFixtureConfig, demoEntities } from "./fixtures";
import type { MockEntityInit } from "./utils/mockHass";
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
	"ev_charger",
	"family",
	"fan",
	"fridge",
	"garbage_collection",
	"gauge",
	"light",
	"lock",
	"media_player",
	"nest_hub",
	"number",
	"person",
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
	"water_heater",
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

	it("re-renders when a header part is toggled", () => {
		expect(rerenders({ ...room, showTitle: false })).toBe(true);
		expect(rerenders({ ...room, showSubtitle: false })).toBe(true);
		expect(rerenders({ ...room, showStatus: false })).toBe(true);
	});

	it("only repaints for a new editor opener, never a new closure per render", () => {
		const open = (_cardId: string) => {};
		const withOpener = (onEditSection: typeof open) => ({
			config: room,
			onEditSection,
		});

		// The dashboard hands the same `useCallback` on every render.
		expect(sameGridCardProps(withOpener(open), withOpener(open))).toBe(true);
		// An inline closure would repaint every section on every render.
		expect(
			sameGridCardProps(
				withOpener(open),
				withOpener(() => {}),
			),
		).toBe(false);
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

/**
 * Home Assistant payloads are untyped at runtime, and a multi-domain card can
 * resolve 900+ entities. Both must stay renderable inside the modal.
 */
const untypedEntity = (id: string, name: unknown, state: unknown) =>
	({
		entity_id: id,
		state,
		attributes: { friendly_name: name },
	}) as unknown as MockEntityInit;

const BULK_ENTITY_COUNT = 130;

const bulkSensors: MockEntityInit[] = Array.from(
	{ length: BULK_ENTITY_COUNT },
	(_, index) => {
		const suffix = String(index).padStart(3, "0");
		return {
			entity_id: `sensor.bulk_${suffix}`,
			state: "on",
			attributes: { friendly_name: `Bulk ${suffix}` },
		};
	},
);

const renderLargeEntityDialog = () =>
	renderAurora(
		<AddCardDialog open onOpenChange={vi.fn()} onAddCard={vi.fn()} />,
		{ entities: bulkSensors, resetEntities: true },
	);

describe("AddCardDialog entity list scale", () => {
	it("coerces non-string friendly names and states instead of throwing", () => {
		renderAurora(
			<AddCardDialog open onOpenChange={vi.fn()} onAddCard={vi.fn()} />,
			{
				entities: [
					untypedEntity("sensor.numeric_name", 42, "off"),
					untypedEntity("sensor.numeric_state", "Numeric State", 7),
					untypedEntity("sensor.object_name", { nested: true }, null),
				],
				resetEntities: true,
			},
		);

		fireEvent.click(screen.getByText("Sensor"));

		expect(screen.getByText("42")).toBeInTheDocument();
		expect(screen.getByText("Numeric State")).toBeInTheDocument();
		expect(screen.getByText("7")).toBeInTheDocument();
		// An object name falls back to the entity id for both list lines.
		expect(screen.getAllByText("sensor.object_name")).toHaveLength(2);
		expect(screen.getByText("unknown")).toBeInTheDocument();
	});

	it("caps the mounted rows at 60 and still finds entities beyond the cap", async () => {
		renderLargeEntityDialog();
		fireEvent.click(screen.getByText("Sensor"));

		// The header keeps the full match count, the list only mounts one page.
		expect(
			screen.getByText(`Select an entity (${BULK_ENTITY_COUNT} available)`),
		).toBeInTheDocument();
		expect(screen.getAllByText(/^sensor\.bulk_/)).toHaveLength(60);
		expect(screen.getByText("sensor.bulk_059")).toBeInTheDocument();
		expect(screen.queryByText("sensor.bulk_060")).toBeNull();
		expect(
			screen.getByText(
				`Affichage de 60 résultats sur ${BULK_ENTITY_COUNT} — affinez la recherche`,
			),
		).toBeInTheDocument();

		const search = screen.getByPlaceholderText("Search entities...");
		fireEvent.change(search, { target: { value: "bulk 105" } });

		expect(await screen.findByText("sensor.bulk_105")).toBeInTheDocument();
		expect(screen.getAllByText(/^sensor\.bulk_/)).toHaveLength(1);

		// The entity id is searched on the same deferred path.
		fireEvent.change(search, { target: { value: "sensor.bulk_117" } });

		expect(await screen.findByText("Bulk 117")).toBeInTheDocument();
		expect(screen.getAllByText(/^sensor\.bulk_/)).toHaveLength(1);
	});
});

/**
 * A smart display publishes its countdowns, its settings and its IP sensor
 * under one name. The dialog must offer the display itself, then pre-check the
 * partners of that one display — never the neighbours of another hub.
 */
const nestHubEntities: MockEntityInit[] = [
	{
		entity_id: "sensor.cuisine_timers",
		state: "unavailable",
		attributes: { friendly_name: "Cuisine Timers", next_timer_status: "none" },
	},
	{
		entity_id: "sensor.cuisine_alarms",
		state: "on",
		attributes: { friendly_name: "Cuisine Alarms", next_alarm_status: "set" },
	},
	{
		entity_id: "number.cuisine_alarm_volume",
		state: "35",
		attributes: { friendly_name: "Cuisine Alarm Volume" },
	},
	{
		entity_id: "switch.cuisine_do_not_disturb",
		state: "off",
		attributes: { friendly_name: "Cuisine Do Not Disturb" },
	},
	{
		entity_id: "button.cuisine_reboot",
		state: "unknown",
		attributes: { friendly_name: "Cuisine Reboot" },
	},
	{
		entity_id: "media_player.cuisine",
		state: "idle",
		attributes: { friendly_name: "Cuisine" },
	},
	// The display's own IP sensor is a network reading, never a card partner.
	{
		entity_id: "sensor.cuisine_device",
		state: "192.168.1.24",
		attributes: { friendly_name: "Cuisine Device" },
	},
	{
		entity_id: "sensor.salon_alarms",
		state: "off",
		attributes: { friendly_name: "Salon Alarms", next_alarm_status: "set" },
	},
	{
		entity_id: "sensor.living_temperature",
		state: "20.4",
		attributes: { friendly_name: "Living Temperature" },
	},
	{
		entity_id: "sensor.browser_height",
		state: "900",
		attributes: { friendly_name: "Browser Height" },
	},
	{
		entity_id: "number.target",
		state: "21",
		attributes: { friendly_name: "Target Temperature" },
	},
	{
		entity_id: "switch.demo",
		state: "off",
		attributes: { friendly_name: "Demo Switch" },
	},
];

const CUISINE_HUB_IDS = [
	"button.cuisine_reboot",
	"media_player.cuisine",
	"number.cuisine_alarm_volume",
	"sensor.cuisine_alarms",
	"sensor.cuisine_device",
	"sensor.cuisine_timers",
	"switch.cuisine_do_not_disturb",
];

const CUISINE_PRE_CHECKED = [
	"button.cuisine_reboot",
	"media_player.cuisine",
	"number.cuisine_alarm_volume",
	"sensor.cuisine_alarms",
	"switch.cuisine_do_not_disturb",
];

const renderNestHubDialog = (entities: MockEntityInit[] = nestHubEntities) => {
	const onAddCard = vi.fn();
	renderAurora(
		<AddCardDialog open onOpenChange={vi.fn()} onAddCard={onAddCard} />,
		{ entities, resetEntities: true },
	);
	return { onAddCard };
};

/** Entity ids in the order the related list draws them. */
const drawnEntityIds = () =>
	screen
		.getAllByText(/^(sensor|number|switch|button|media_player)\./)
		.map((node) => node.textContent ?? "");

/** A `state_changed` tick on one entity, as HA would push it. */
const tickEntity = (entityId: string, state: string) =>
	act(() => {
		useHass.setState((prev) => ({
			entities: {
				...prev.entities,
				[entityId]: { ...prev.entities[entityId], state },
			},
		}));
	});

/**
 * A display card opens on the devices of the house; its entity list is one
 * tab away. These tests pin the entity flow, the next ones the device flow.
 */
const openNestHubEntityList = () => {
	fireEvent.click(screen.getByText("Nest Hub / Écran"));
	fireEvent.click(screen.getByRole("button", { name: "Entités" }));
};

describe("AddCardDialog smart display", () => {
	it("offers only displays and their countdowns, not 900 house sensors", () => {
		renderNestHubDialog();
		openNestHubEntityList();

		expect(screen.getByText("sensor.cuisine_timers")).toBeInTheDocument();
		expect(screen.getByText("sensor.cuisine_alarms")).toBeInTheDocument();
		expect(screen.getByText("media_player.cuisine")).toBeInTheDocument();
		// The header counts what the filtered list actually offers.
		expect(
			screen.getByText("Select an entity (4 available)"),
		).toBeInTheDocument();

		for (const noise of [
			"sensor.living_temperature",
			"sensor.browser_height",
			"number.target",
			"switch.demo",
			// A display's own settings and IP sensor are not a card of their own.
			"sensor.cuisine_device",
			"number.cuisine_alarm_volume",
			"switch.cuisine_do_not_disturb",
		]) {
			expect(screen.queryByText(noise)).toBeNull();
		}
	});

	it("falls back to every entity when no display is published", () => {
		renderNestHubDialog([
			{
				entity_id: "sensor.living_temperature",
				state: "20.4",
				attributes: { friendly_name: "Living Temperature" },
			},
			{
				entity_id: "number.target",
				state: "21",
				attributes: { friendly_name: "Target Temperature" },
			},
		]);
		openNestHubEntityList();

		// No display to pick: the unfiltered list beats an empty modal.
		expect(
			screen.getByText("Select an entity (2 available)"),
		).toBeInTheDocument();
		expect(screen.getByText("sensor.living_temperature")).toBeInTheDocument();
		expect(screen.getByText("number.target")).toBeInTheDocument();
	});

	it("pre-checks the picked display's own entities and sorts them first", () => {
		const { onAddCard } = renderNestHubDialog();
		openNestHubEntityList();
		fireEvent.click(screen.getByText("Cuisine Timers"));

		expect(screen.getByText("Add Card (5 linked)")).toBeInTheDocument();

		// The hub's entities lead the list; the house sensors trail it.
		expect(drawnEntityIds().slice(0, CUISINE_HUB_IDS.length).sort()).toEqual(
			CUISINE_HUB_IDS,
		);

		fireEvent.click(screen.getByText("Add Card (5 linked)"));

		const emitted = onAddCard.mock.calls[0][0] as CardConfig;
		expect(emitted).toMatchObject({
			type: "nest_hub",
			entityId: "sensor.cuisine_timers",
		});
		expect([...(emitted.relatedEntityIds ?? [])].sort()).toEqual(
			CUISINE_PRE_CHECKED,
		);
	});

	it("never re-checks an entity the user unchecked when the store ticks", () => {
		const { onAddCard } = renderNestHubDialog();
		openNestHubEntityList();
		fireEvent.click(screen.getByText("Cuisine Timers"));

		// Undo one pre-check, then let a background entity update arrive.
		fireEvent.click(screen.getByText("Cuisine Alarm Volume"));
		expect(screen.getByText("Add Card (4 linked)")).toBeInTheDocument();

		tickEntity("sensor.cuisine_alarms", "off");
		expect(screen.getByText("Add Card (4 linked)")).toBeInTheDocument();

		tickEntity("button.cuisine_reboot", "2026-01-01T00:00:00.000Z");
		fireEvent.click(screen.getByText("Add Card (4 linked)"));

		const emitted = onAddCard.mock.calls[0][0] as CardConfig;
		const related = emitted.relatedEntityIds ?? [];
		expect(related).toHaveLength(4);
		expect(related).not.toContain("number.cuisine_alarm_volume");
	});
});

describe("AddCardDialog device picker", () => {
	it("adds a smart display in one click from the devices of the house", () => {
		const { onAddCard } = renderNestHubDialog();

		fireEvent.click(screen.getByText("Nest Hub / Écran"));

		// The row is the display itself: its name, its entity count.
		expect(
			screen.getByText("Sélectionnez un appareil (2)"),
		).toBeInTheDocument();
		expect(screen.getByText("6 entités")).toBeInTheDocument();
		expect(screen.getByText("1 entité")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Cuisine/ }));

		const emitted = onAddCard.mock.calls[0][0] as CardConfig;
		expect(emitted).toMatchObject({
			type: "nest_hub",
			entityId: "sensor.cuisine_timers",
			title: "Cuisine",
			size: "button",
		});
		expect([...(emitted.relatedEntityIds ?? [])].sort()).toEqual(
			CUISINE_PRE_CHECKED,
		);
	});

	it("filters the devices by name, subtitle and the entities they hold", () => {
		renderNestHubDialog();
		fireEvent.click(screen.getByText("Nest Hub / Écran"));

		const search = screen.getByPlaceholderText("Rechercher un appareil...");
		fireEvent.change(search, { target: { value: "reboot" } });

		// Only the display that owns `button.cuisine_reboot` survives, and the
		// header keeps counting the devices the home exposes.
		expect(screen.getByRole("button", { name: /Cuisine/ })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^Salon/ })).toBeNull();
		expect(
			screen.getByText("Sélectionnez un appareil (2)"),
		).toBeInTheDocument();

		fireEvent.change(search, { target: { value: "zéro appareil" } });
		expect(
			screen.getByText("Aucun appareil ne correspond à votre recherche"),
		).toBeInTheDocument();
	});

	it("keeps the entity list one tab away for a display", () => {
		renderNestHubDialog();
		fireEvent.click(screen.getByText("Nest Hub / Écran"));

		expect(screen.getByRole("button", { name: "Appareils" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		fireEvent.click(screen.getByRole("button", { name: "Entités" }));

		expect(
			screen.getByPlaceholderText("Search entities..."),
		).toBeInTheDocument();
		expect(
			screen.getByText("Select an entity (4 available)"),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Appareils" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
	});

	it("opens an optional-device card on its entities and offers the tab back", () => {
		renderAurora(
			<AddCardDialog open onOpenChange={vi.fn()} onAddCard={vi.fn()} />,
			{ entities: demoEntities, resetEntities: true },
		);

		fireEvent.click(screen.getByText("Camera"));

		// A camera keeps its entity list, with the devices one tab away.
		expect(
			screen.getByPlaceholderText("Search entities..."),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Appareils" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);

		fireEvent.click(screen.getByRole("button", { name: "Appareils" }));
		expect(
			screen.getByPlaceholderText("Rechercher un appareil..."),
		).toBeInTheDocument();
		// `camera.front_door` is its own device in the fallback catalogue: its
		// name drops the role word the reading adds.
		expect(screen.getByRole("button", { name: /Front/ })).toBeInTheDocument();
	});

	it("reads the registry once and shows the device identity", async () => {
		const onAddCard = vi.fn();
		const registryAnswers: Record<string, unknown> = {
			"config/device_registry/list": [
				{
					id: "dev-hub",
					name: "Google Nest Hub",
					manufacturer: "Google",
					model: "Google Nest Hub",
					area_id: "cuisine",
				},
				{
					id: "dev-cast",
					name: "Cuisine",
					manufacturer: "Google",
					model: "Chromecast",
					area_id: "cuisine",
				},
			],
			"config/entity_registry/list_for_display": {
				entities: [
					{ ei: "sensor.cuisine_timers", di: "dev-hub", pl: "google_home" },
					{ ei: "sensor.cuisine_alarms", di: "dev-hub", pl: "google_home" },
					{
						ei: "number.cuisine_alarm_volume",
						di: "dev-hub",
						pl: "google_home",
					},
					{
						ei: "switch.cuisine_do_not_disturb",
						di: "dev-hub",
						pl: "google_home",
					},
					{ ei: "button.cuisine_reboot", di: "dev-hub", pl: "google_home" },
					{ ei: "sensor.cuisine_device", di: "dev-hub", pl: "google_home" },
					{ ei: "media_player.cuisine", di: "dev-cast", pl: "cast" },
				],
			},
			"config/area_registry/list": [{ area_id: "cuisine", name: "Cuisine" }],
		};

		renderAurora(
			<AddCardDialog open onOpenChange={vi.fn()} onAddCard={onAddCard} />,
			{
				entities: nestHubEntities,
				resetEntities: true,
				onSendMessagePromise: (message) =>
					registryAnswers[String(message.type)],
			},
		);

		fireEvent.click(screen.getByText("Nest Hub / Écran"));

		expect(
			await screen.findByText("Google • Google Nest Hub • 7 entités"),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Cuisine/ }));

		const emitted = onAddCard.mock.calls[0][0] as CardConfig;
		expect(emitted).toMatchObject({
			type: "nest_hub",
			entityId: "sensor.cuisine_timers",
		});
		expect([...(emitted.relatedEntityIds ?? [])].sort()).toEqual(
			CUISINE_PRE_CHECKED,
		);
	});
});
