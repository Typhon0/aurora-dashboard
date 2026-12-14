import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddCardDialog } from "@/components/aurora/AddCardDialog";
import { EditSectionDialog } from "@/components/aurora/EditSectionDialog";
import type { CardConfig } from "@/lib/cardRegistry";
import { CARDS_STORAGE_KEY, LAYOUT_STORAGE_KEY } from "@/lib/dashboardStorage";
import { Dashboard } from "@/views/Dashboard";
import { renderAurora } from "./utils/renderAurora";

const salonSection: CardConfig = {
	id: "area-salon",
	type: "area",
	entityId: "light.lampe_salon",
	entityIds: ["light.lampe_salon"],
	title: "Salon",
	subtitle: "Ambiance",
	size: "tall",
};

const salonEntities = [
	{
		entity_id: "light.lampe_salon",
		state: "on",
		attributes: { friendly_name: "Lampe salon" },
	},
	{
		entity_id: "schedule.planning_salon",
		state: "on",
		attributes: { friendly_name: "Planning salon" },
	},
	{
		entity_id: "sensor.consigne_salon",
		state: "19",
		attributes: {
			friendly_name: "Consigne salon",
			unit_of_measurement: "°C",
		},
	},
];

describe("edit section dialog", () => {
	it("saves the edited header, links and visibility", () => {
		const onSave = vi.fn();
		const onApplyVisibilityToAll = vi.fn();
		const onOpenChange = vi.fn();

		renderAurora(
			<EditSectionDialog
				open
				card={salonSection}
				onOpenChange={onOpenChange}
				onSave={onSave}
				onApplyVisibilityToAll={onApplyVisibilityToAll}
			/>,
			{ resetEntities: true, entities: salonEntities },
		);

		fireEvent.change(screen.getByLabelText("Titre"), {
			target: { value: "Séjour" },
		});
		fireEvent.change(screen.getByLabelText("Sous-titre"), {
			target: { value: "Ambiance & chauffage" },
		});
		fireEvent.change(screen.getByLabelText("Planning"), {
			target: { value: "schedule.planning_salon" },
		});
		fireEvent.change(screen.getByLabelText("Consigne / Cible"), {
			target: { value: "sensor.consigne_salon" },
		});
		fireEvent.click(screen.getByRole("switch", { name: "Afficher l'info" }));
		fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

		expect(onSave).toHaveBeenCalledWith(
			"area-salon",
			expect.objectContaining({
				title: "Séjour",
				subtitle: "Ambiance & chauffage",
				showTitle: true,
				showSubtitle: true,
				showStatus: false,
				statusEntityId: "schedule.planning_salon",
				targetEntityId: "sensor.consigne_salon",
			}),
		);
		expect(onApplyVisibilityToAll).not.toHaveBeenCalled();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("opens on the flags the section was saved with", () => {
		renderAurora(
			<EditSectionDialog
				open
				card={{
					...salonSection,
					showTitle: false,
					showSubtitle: true,
					showStatus: false,
					statusEntityId: "schedule.planning_salon",
				}}
				onOpenChange={() => {}}
				onSave={() => {}}
				onApplyVisibilityToAll={() => {}}
			/>,
			{ resetEntities: true, entities: salonEntities },
		);

		expect(
			screen.getByRole("switch", { name: "Afficher le titre" }),
		).toHaveAttribute("aria-checked", "false");
		expect(
			screen.getByRole("switch", { name: "Afficher le sous-titre" }),
		).toHaveAttribute("aria-checked", "true");
		expect(
			screen.getByRole("switch", { name: "Afficher l'info" }),
		).toHaveAttribute("aria-checked", "false");
		expect(screen.getByLabelText("Planning")).toHaveValue(
			"schedule.planning_salon",
		);
		expect(screen.getByLabelText("Titre")).toHaveValue("Salon");
	});

	it("applies the current visibility to every section", () => {
		const onSave = vi.fn();
		const onApplyVisibilityToAll = vi.fn();
		const onOpenChange = vi.fn();

		renderAurora(
			<EditSectionDialog
				open
				card={salonSection}
				onOpenChange={onOpenChange}
				onSave={onSave}
				onApplyVisibilityToAll={onApplyVisibilityToAll}
			/>,
			{ resetEntities: true, entities: salonEntities },
		);

		fireEvent.click(screen.getByRole("switch", { name: "Afficher le titre" }));
		fireEvent.click(
			screen.getByRole("switch", { name: "Afficher le sous-titre" }),
		);
		fireEvent.click(
			screen.getByRole("button", {
				name: "Appliquer la visibilité à toutes les sections",
			}),
		);

		expect(onApplyVisibilityToAll).toHaveBeenCalledWith({
			showTitle: false,
			showSubtitle: false,
			showStatus: true,
		});
		// The bulk action never saves this one section on the way out.
		expect(onSave).not.toHaveBeenCalled();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("drops the edits on cancel", () => {
		const onSave = vi.fn();
		const onOpenChange = vi.fn();

		renderAurora(
			<EditSectionDialog
				open
				card={salonSection}
				onOpenChange={onOpenChange}
				onSave={onSave}
				onApplyVisibilityToAll={() => {}}
			/>,
			{ resetEntities: true, entities: salonEntities },
		);

		fireEvent.change(screen.getByLabelText("Titre"), {
			target: { value: "Séjour" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Annuler" }));

		expect(onSave).not.toHaveBeenCalled();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});

describe("add card dialog for a section", () => {
	const catalogue = [
		{
			entity_id: "light.living_room",
			state: "on",
			attributes: { friendly_name: "Living Room" },
		},
		{
			entity_id: "sensor.temperature",
			state: "21.5",
			attributes: { friendly_name: "Température" },
		},
	];

	it("creates a whole room section in one click from Pièces HA", () => {
		const onAddCard = vi.fn();
		renderAurora(
			<AddCardDialog open onOpenChange={() => {}} onAddCard={onAddCard} />,
			{ resetEntities: true, entities: catalogue },
		);

		fireEvent.click(screen.getByRole("button", { name: "Room" }));
		fireEvent.change(screen.getByLabelText("Sous-titre"), {
			target: { value: "Ambiance & chauffage" },
		});
		fireEvent.click(screen.getByRole("switch", { name: "Afficher l'info" }));

		// The room itself is the section: its title, cells and status line come
		// from what the house holds.
		expect(screen.getByRole("button", { name: "Pièces HA" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		fireEvent.click(screen.getByRole("button", { name: /Salon/ }));

		expect(onAddCard).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "area",
				entityId: "light.living_room",
				entityIds: ["light.living_room"],
				title: "Salon",
				subtitle: "Ambiance & chauffage",
				showTitle: true,
				showSubtitle: true,
				showStatus: false,
				roomKey: "salon",
				size: "tall",
			}),
		);
		expect(
			onAddCard.mock.calls[0][0].cellSpecs?.["light.living_room"],
		).toMatchObject({ kind: "domain", entityId: "light.living_room" });
	});

	it("keeps the entity multi-selection one tab away", () => {
		const onAddCard = vi.fn();
		renderAurora(
			<AddCardDialog open onOpenChange={() => {}} onAddCard={onAddCard} />,
			{ resetEntities: true, entities: catalogue },
		);

		fireEvent.click(screen.getByRole("button", { name: "Room" }));
		fireEvent.click(screen.getByRole("button", { name: "Entités" }));
		fireEvent.click(screen.getByRole("button", { name: /Living Room/ }));
		fireEvent.click(screen.getByRole("button", { name: "Add Card" }));

		expect(onAddCard).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "area",
				entityId: "light.living_room",
				entityIds: ["light.living_room"],
				// The default title of a hand-built section is its card label.
				title: "Room",
				size: "tall",
			}),
		);
		const [config] = onAddCard.mock.calls[0];
		expect(config).not.toHaveProperty("subtitle");
		expect(config).toMatchObject({
			showTitle: true,
			showSubtitle: true,
			showStatus: true,
		});
	});
});

describe("dashboard section editor", () => {
	beforeEach(() => {
		localStorage.clear();
		localStorage.setItem(CARDS_STORAGE_KEY, JSON.stringify([salonSection]));
		localStorage.setItem(
			LAYOUT_STORAGE_KEY,
			JSON.stringify([{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 }]),
		);
	});

	it("opens the editor from the pencil and persists the new header", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: salonEntities,
		});

		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
		fireEvent.click(
			screen.getByRole("button", { name: "Configurer la section" }),
		);

		expect(
			screen.getByRole("heading", { name: "Configurer la section" }),
		).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("Titre"), {
			target: { value: "Séjour" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

		await waitFor(() => expect(screen.getByText("Séjour")).toBeInTheDocument());
		const saved = JSON.parse(
			localStorage.getItem(CARDS_STORAGE_KEY) ?? "[]",
		) as CardConfig[];
		expect(saved[0]).toMatchObject({ id: "area-salon", title: "Séjour" });
	});

	it("offers no pencil outside edit mode", () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: salonEntities,
		});

		expect(
			screen.queryByRole("button", { name: "Configurer la section" }),
		).toBeNull();
	});
});

describe("section entity management", () => {
	const cuisineSection: CardConfig = {
		id: "area-cuisine",
		type: "area",
		entityId: "light.cuisine_spot",
		entityIds: ["light.cuisine_spot"],
		title: "Cuisine",
		subtitle: "Confort & équipements",
		size: "tall",
	};

	const cuisineEntities = [
		{
			entity_id: "light.cuisine_spot",
			state: "on",
			attributes: { friendly_name: "Spot cuisine" },
		},
		{
			entity_id: "sensor.cuisine_timers",
			state: "unavailable",
			attributes: {
				friendly_name: "Cuisine Timers",
				next_timer_status: "none",
			},
		},
		{
			entity_id: "media_player.cuisine",
			state: "idle",
			attributes: { friendly_name: "Cuisine" },
		},
	];

	it("adds and removes entities, resolving the display cell on save", async () => {
		const onSave = vi.fn();

		renderAurora(
			<EditSectionDialog
				open
				card={cuisineSection}
				onOpenChange={() => {}}
				onSave={onSave}
				onApplyVisibilityToAll={() => {}}
			/>,
			{ resetEntities: true, entities: cuisineEntities },
		);

		// The section opens on the entity it was saved with, and its picker on
		// the devices of the house.
		expect(screen.getByText("Spot cuisine")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Entités" }));
		fireEvent.change(screen.getByLabelText("Ajouter une entité à la section"), {
			target: { value: "timers" },
		});
		fireEvent.click(
			await screen.findByRole("button", { name: /Cuisine Timers/ }),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Retirer Spot cuisine" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

		const [cardId, patch] = onSave.mock.calls[0];
		expect(cardId).toBe("area-cuisine");
		expect(patch.entityIds).toEqual(["sensor.cuisine_timers"]);
		expect(patch.entityId).toBe("sensor.cuisine_timers");
		// A hand-picked display still gets its whole composite cell.
		expect(patch.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			entityId: "sensor.cuisine_timers",
			timersEntityId: "sensor.cuisine_timers",
			mediaPlayerEntityId: "media_player.cuisine",
		});
	});

	it("adds a whole display in one click from the devices of the house", () => {
		const onSave = vi.fn();

		renderAurora(
			<EditSectionDialog
				open
				card={cuisineSection}
				onOpenChange={() => {}}
				onSave={onSave}
				onApplyVisibilityToAll={() => {}}
			/>,
			{ resetEntities: true, entities: cuisineEntities },
		);

		// The picker opens on the devices: one row for the display, not its
		// countdowns and its player as separate entities.
		expect(screen.getByRole("button", { name: "Appareils" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		fireEvent.click(screen.getByRole("button", { name: /^Cuisine 2 entités/ }));

		// Both of the display's entities joined the section in that one click.
		expect(
			screen.getByRole("button", { name: "Retirer Cuisine Timers" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Retirer Spot cuisine" }),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

		const [cardId, patch] = onSave.mock.calls[0];
		expect(cardId).toBe("area-cuisine");
		expect(patch.entityIds).toEqual([
			"light.cuisine_spot",
			"media_player.cuisine",
			"sensor.cuisine_timers",
		]);
		expect(patch.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			timersEntityId: "sensor.cuisine_timers",
			mediaPlayerEntityId: "media_player.cuisine",
		});
	});

	it("only offers entities the section does not already hold", async () => {
		renderAurora(
			<EditSectionDialog
				open
				card={cuisineSection}
				onOpenChange={() => {}}
				onSave={() => {}}
				onApplyVisibilityToAll={() => {}}
			/>,
			{ resetEntities: true, entities: cuisineEntities },
		);

		fireEvent.click(screen.getByRole("button", { name: "Entités" }));
		fireEvent.change(screen.getByLabelText("Ajouter une entité à la section"), {
			target: { value: "cuisine" },
		});

		expect(
			await screen.findByRole("button", { name: /Cuisine Timers/ }),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^Spot cuisine/ })).toBeNull();
	});
});

describe("dashboard room resync", () => {
	const cuisineSection: CardConfig = {
		id: "area-cuisine",
		type: "area",
		entityId: "light.cuisine_spot",
		entityIds: ["light.cuisine_spot"],
		title: "Cuisine",
		size: "tall",
	};

	const bedroomCard: CardConfig = {
		id: "light-chambre",
		type: "light",
		entityId: "light.lampe_chambre",
		title: "Lampe chambre",
		size: "widget",
	};

	const wallEntities = [
		{
			entity_id: "light.cuisine_spot",
			state: "on",
			attributes: { friendly_name: "Spot cuisine" },
		},
		{
			entity_id: "sensor.cuisine_timers",
			state: "unavailable",
			attributes: {
				friendly_name: "Cuisine Timers",
				next_timer_status: "none",
			},
		},
		{
			entity_id: "media_player.cuisine",
			state: "idle",
			attributes: { friendly_name: "Cuisine" },
		},
		{
			entity_id: "light.lampe_chambre",
			state: "off",
			attributes: { friendly_name: "Lampe chambre" },
		},
	];

	beforeEach(() => {
		localStorage.clear();
		localStorage.setItem(
			CARDS_STORAGE_KEY,
			JSON.stringify([cuisineSection, bedroomCard]),
		);
		localStorage.setItem(
			LAYOUT_STORAGE_KEY,
			JSON.stringify([
				{ i: "area-cuisine", x: 0, y: 0, w: 2, h: 3 },
				{ i: "light-chambre", x: 2, y: 0, w: 1, h: 1 },
			]),
		);
	});

	it("rewrites one section from HA and leaves the rest of the wall alone", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: wallEntities,
		});

		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
		fireEvent.click(
			screen.getByRole("button", { name: "Configurer la section" }),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Resynchroniser depuis HA" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

		await waitFor(() =>
			expect(localStorage.getItem(CARDS_STORAGE_KEY)).not.toBeNull(),
		);

		const saved = JSON.parse(
			localStorage.getItem(CARDS_STORAGE_KEY) ?? "[]",
		) as CardConfig[];
		const cuisine = saved.find((card) => card.id === "area-cuisine");
		expect(cuisine?.entityIds).toContain("sensor.cuisine_timers");
		expect(cuisine?.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			timersEntityId: "sensor.cuisine_timers",
		});
		// The neighbouring card is untouched...
		expect(saved.find((card) => card.id === "light-chambre")).toEqual(
			bedroomCard,
		);

		// ...and no card moved: the section stayed a 2×3 and the light a 1×1.
		const layout = JSON.parse(
			localStorage.getItem(LAYOUT_STORAGE_KEY) ?? "[]",
		) as { i: string; x: number; y: number; w: number; h: number }[];
		expect(layout.find((item) => item.i === "area-cuisine")).toMatchObject({
			x: 0,
			y: 0,
			w: 2,
			h: 3,
		});
		expect(layout.find((item) => item.i === "light-chambre")).toMatchObject({
			x: 2,
			y: 0,
			w: 1,
			h: 1,
		});
	});
});

describe("add card dialog from the device registry", () => {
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
				{ ei: "number.cuisine_alarm_volume", di: "dev-hub", pl: "google_home" },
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

	const registryEntities = [
		{
			entity_id: "sensor.cuisine_timers",
			state: "unavailable",
			attributes: {
				friendly_name: "Cuisine Timers",
				next_timer_status: "none",
			},
		},
		{
			entity_id: "sensor.cuisine_alarms",
			state: "off",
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
			entity_id: "sensor.cuisine_device",
			state: "192.168.1.24",
			attributes: { friendly_name: "Cuisine Device" },
		},
		{
			entity_id: "media_player.cuisine",
			state: "idle",
			attributes: { friendly_name: "Cuisine" },
		},
	];

	it("adds a Home Assistant area as a section with its cells", async () => {
		const onAddCard = vi.fn();
		renderAurora(
			<AddCardDialog open onOpenChange={() => {}} onAddCard={onAddCard} />,
			{
				resetEntities: true,
				entities: registryEntities,
				onSendMessagePromise: (message) =>
					registryAnswers[String(message.type)],
			},
		);

		fireEvent.click(screen.getByRole("button", { name: "Room" }));
		fireEvent.click(await screen.findByRole("button", { name: /^Cuisine/ }));

		const [config] = onAddCard.mock.calls[0];
		expect(config).toMatchObject({
			type: "area",
			title: "Cuisine",
			roomKey: "cuisine",
			size: "tall",
			entityId: "sensor.cuisine_timers",
		});
		// The display is one cell, not six loose readings; its IP sensor is
		// never part of the section.
		expect(config.cellSpecs?.["sensor.cuisine_timers"]).toMatchObject({
			kind: "nest_hub",
			timersEntityId: "sensor.cuisine_timers",
			mediaPlayerEntityId: "media_player.cuisine",
		});
		expect(config.entityIds).not.toContain("sensor.cuisine_device");
	});
});
