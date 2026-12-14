import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardConfig } from "@/lib/cardRegistry";
import { CARDS_STORAGE_KEY, LAYOUT_STORAGE_KEY } from "@/lib/dashboardStorage";
import { Dashboard } from "@/views/Dashboard";
import { renderAurora } from "./utils/renderAurora";

const salonSection: CardConfig = {
	id: "area-salon",
	type: "area",
	entityId: "light.table_salon",
	entityIds: ["light.table_salon"],
	title: "Salon",
	roomKey: "salon",
	size: "tall",
};

const lightCard: CardConfig = {
	id: "light-salon",
	type: "light",
	entityId: "light.lampe_salon",
	title: "Lampe salon",
	size: "control",
};

const entities = [
	{
		entity_id: "light.table_salon",
		state: "on",
		attributes: { friendly_name: "Table salon" },
	},
	{
		entity_id: "light.lampe_salon",
		state: "off",
		attributes: { friendly_name: "Lampe salon" },
	},
];

const rect = (
	left: number,
	top: number,
	width: number,
	height: number,
): DOMRect =>
	({
		left,
		top,
		right: left + width,
		bottom: top + height,
		width,
		height,
		x: left,
		y: top,
		toJSON: () => ({}),
	}) as DOMRect;

const ZERO = rect(0, 0, 0, 0);
/** The section rectangle the pointer hit-tests against, in the tests below. */
const SECTION_RECT = rect(0, 0, 400, 300);

function setViewport(width: number) {
	Object.defineProperty(window, "innerWidth", {
		value: width,
		configurable: true,
		writable: true,
	});
}

function savedCards(): CardConfig[] {
	return JSON.parse(localStorage.getItem(CARDS_STORAGE_KEY) ?? "[]");
}

/** The grid item that holds the standalone light card. */
function lightGridItem(): HTMLElement {
	const item = [
		...document.querySelectorAll<HTMLElement>(".react-grid-item"),
	][1];
	if (!item) throw new Error("the grid rendered no light item");
	return item;
}

function dragHandleOf(item: HTMLElement): HTMLElement {
	const handle = item.querySelector<HTMLElement>(".drag-handle");
	if (!handle) throw new Error("the card has no drag handle");
	return handle;
}

beforeEach(() => {
	localStorage.clear();
	localStorage.setItem(
		CARDS_STORAGE_KEY,
		JSON.stringify([salonSection, lightCard]),
	);
	localStorage.setItem(
		LAYOUT_STORAGE_KEY,
		JSON.stringify([
			{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 },
			{ i: "light-salon", x: 2, y: 0, w: 1, h: 1 },
		]),
	);
	setViewport(1920);
	// jsdom has no layout: give the section a rectangle the pointer can hit.
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		function (this: Element) {
			if (
				this instanceof HTMLElement &&
				this.dataset.sectionId === "area-salon"
			) {
				return SECTION_RECT;
			}
			return ZERO;
		},
	);
	// react-draggable measures its offset parent, which jsdom never provides.
	Object.defineProperty(HTMLElement.prototype, "offsetParent", {
		configurable: true,
		get() {
			return document.body;
		},
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
});

describe("dropping a card onto a section", () => {
	it("highlights the section under the pointer and moves the card there", async () => {
		renderAurora(<Dashboard />, { resetEntities: true, entities });
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		const handle = dragHandleOf(lightGridItem());
		fireEvent.mouseDown(handle, { clientX: 10, clientY: 10, button: 0 });
		fireEvent.mouseMove(document, { clientX: 120, clientY: 120 });

		// The section announces itself before the drop, not after.
		expect(await screen.findByText(/Déposer dans/)).toBeInTheDocument();
		expect(screen.getByText(/Déposer dans/).textContent).toContain("Salon");
		expect(document.querySelector(".aurora-drop-active")).not.toBeNull();

		fireEvent.mouseUp(document, { clientX: 120, clientY: 120 });

		await waitFor(() => {
			const cards = savedCards();
			expect(cards.some((card) => card.id === "light-salon")).toBe(false);
			expect(
				cards.find((card) => card.id === "area-salon")?.entityIds,
			).toContain("light.lampe_salon");
		});
		// The highlight is gone once the drop is committed.
		expect(screen.queryByText(/Déposer dans/)).toBeNull();
		expect(document.querySelector(".aurora-drop-active")).toBeNull();
	});

	it("keeps the card on the grid when it is released outside a section", async () => {
		renderAurora(<Dashboard />, { resetEntities: true, entities });
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		const handle = dragHandleOf(lightGridItem());
		fireEvent.mouseDown(handle, { clientX: 600, clientY: 600, button: 0 });
		fireEvent.mouseMove(document, { clientX: 900, clientY: 900 });
		expect(screen.queryByText(/Déposer dans/)).toBeNull();

		fireEvent.mouseUp(document, { clientX: 900, clientY: 900 });

		await waitFor(() => {
			expect(savedCards().some((card) => card.id === "light-salon")).toBe(true);
		});
		expect(
			savedCards().find((card) => card.id === "area-salon")?.entityIds,
		).toEqual(["light.table_salon"]);
	});
});

describe("quick move button", () => {
	it("moves a card into a section from the grid", async () => {
		renderAurora(<Dashboard />, { resetEntities: true, entities });
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		fireEvent.click(
			screen.getByRole("button", { name: "Déplacer dans une section" }),
		);
		fireEvent.click(await screen.findByRole("button", { name: /Salon/ }));

		await waitFor(() => {
			const cards = savedCards();
			expect(cards.some((card) => card.id === "light-salon")).toBe(false);
			expect(
				cards.find((card) => card.id === "area-salon")?.entityIds,
			).toContain("light.lampe_salon");
		});
		// The picker closes on the chosen section.
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("moves a card into a section from the named zones", async () => {
		renderAurora(<Dashboard />, { resetEntities: true, entities });
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
		fireEvent.click(screen.getByRole("button", { name: "zones" }));

		fireEvent.click(
			screen.getByRole("button", { name: "Déplacer dans une section" }),
		);
		fireEvent.click(await screen.findByRole("button", { name: /Salon/ }));

		await waitFor(() => {
			const cards = savedCards();
			expect(cards.some((card) => card.id === "light-salon")).toBe(false);
			expect(
				cards.find((card) => card.id === "area-salon")?.entityIds,
			).toContain("light.lampe_salon");
		});
	});

	it("offers no quick move outside edit mode", () => {
		renderAurora(<Dashboard />, { resetEntities: true, entities });
		expect(
			screen.queryByRole("button", { name: "Déplacer dans une section" }),
		).toBeNull();
	});
});

/** A wall of two editable sections, each with real tiles, in both modes. */
const salonCells: CardConfig = {
	id: "area-salon",
	type: "area",
	entityId: "light.table_salon",
	entityIds: ["light.table_salon", "light.salon_plafond"],
	title: "Salon",
	roomKey: "salon",
	size: "tall",
	cellSpecs: {
		"light.table_salon": { kind: "domain", entityId: "light.table_salon" },
		"light.salon_plafond": { kind: "domain", entityId: "light.salon_plafond" },
	},
};

const cuisineCells: CardConfig = {
	id: "area-cuisine",
	type: "area",
	entityId: "light.cuisine",
	entityIds: ["light.cuisine"],
	title: "Cuisine",
	roomKey: "cuisine",
	size: "tall",
	cellSpecs: {
		"light.cuisine": { kind: "domain", entityId: "light.cuisine" },
	},
};

const cellEntities = [
	{
		entity_id: "light.table_salon",
		state: "on",
		attributes: { friendly_name: "Table salon" },
	},
	{
		entity_id: "light.salon_plafond",
		state: "off",
		attributes: { friendly_name: "Plafond salon" },
	},
	{
		entity_id: "light.cuisine",
		state: "on",
		attributes: { friendly_name: "Cuisine" },
	},
];

/** Geometry the pointer hit-tests against, in viewport pixels. */
const SALON_BOX = rect(0, 400, 400, 300);
const CUISINE_BOX = rect(420, 400, 400, 300);
const EXTRACT_BOX = rect(0, 330, 800, 40);
const CELL_BOXES: Record<string, DOMRect> = {
	"area-salon/light.table_salon": rect(0, 400, 190, 140),
	"area-salon/light.salon_plafond": rect(210, 400, 190, 140),
	"area-cuisine/light.cuisine": rect(420, 400, 380, 140),
};

function seedCellWall(cards: readonly CardConfig[], layout: unknown) {
	localStorage.clear();
	localStorage.setItem(CARDS_STORAGE_KEY, JSON.stringify(cards));
	localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
}

function mockCellRects() {
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		function (this: Element) {
			if (!(this instanceof HTMLElement)) return ZERO;
			const own = this.dataset;
			// The grab overlay fills its tile: it measures as its own frame does.
			const data =
				own.extractDropZone || own.sectionCellKey || own.sectionId
					? own
					: (this.parentElement?.dataset ?? own);
			const { extractDropZone, sectionCellKey, sectionCellSection, sectionId } =
				data;
			if (extractDropZone) return EXTRACT_BOX;
			if (sectionCellKey && sectionCellSection) {
				return CELL_BOXES[`${sectionCellSection}/${sectionCellKey}`] ?? ZERO;
			}
			if (sectionId === "area-salon") return SALON_BOX;
			if (sectionId === "area-cuisine") return CUISINE_BOX;
			return ZERO;
		},
	);
}

function tileHandle(label: string): HTMLElement {
	return screen.getByRole("button", { name: `Déplacer ${label}` });
}

/** A press, a real drag past the threshold, and a release at the drop point. */
function dragTile(
	label: string,
	from: { x: number; y: number },
	to: { x: number; y: number },
) {
	const handle = tileHandle(label);
	fireEvent.pointerDown(handle, {
		clientX: from.x,
		clientY: from.y,
		button: 0,
	});
	fireEvent.pointerMove(document, {
		clientX: from.x + 20,
		clientY: from.y + 20,
	});
	fireEvent.pointerMove(document, { clientX: to.x, clientY: to.y });
	fireEvent.pointerUp(document, { clientX: to.x, clientY: to.y });
}

function tapTile(label: string, at: { x: number; y: number }) {
	const handle = tileHandle(label);
	fireEvent.pointerDown(handle, { clientX: at.x, clientY: at.y, button: 0 });
	fireEvent.pointerUp(document, { clientX: at.x + 4, clientY: at.y + 2 });
}

describe("dragging a tile out of a section", () => {
	beforeEach(() => {
		seedCellWall(
			[salonCells, cuisineCells],
			[
				{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 },
				{ i: "area-cuisine", x: 2, y: 0, w: 2, h: 3 },
			],
		);
		mockCellRects();
	});

	it("renders a ghost and the extract bar as soon as the tile moves", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		const handle = tileHandle("Table salon");
		fireEvent.pointerDown(handle, { clientX: 40, clientY: 440, button: 0 });
		// Below the threshold nothing happens: the wall must not repaint.
		fireEvent.pointerMove(document, { clientX: 44, clientY: 444 });
		expect(document.querySelector("[data-cell-drag-ghost]")).toBeNull();
		expect(screen.queryByText(/Relâcher ici/)).toBeNull();

		fireEvent.pointerMove(document, { clientX: 900, clientY: 900 });

		const ghost = document.querySelector<HTMLElement>("[data-cell-drag-ghost]");
		expect(ghost?.textContent).toBe("Table salon");
		// The ghost moves through `translate3d` only, never through React.
		expect(ghost?.style.transform).toContain("translate3d(860px, 860px");
		expect(
			await screen.findByText(
				"Relâcher ici (ou hors section) pour poser en carte autonome",
			),
		).toBeInTheDocument();
		// Only the dragged tile fades: the rest of the wall is untouched.
		expect(
			document.querySelector('[data-section-cell-key="light.table_salon"]')
				?.className,
		).toContain("opacity-30");
		expect(
			document.querySelector('[data-section-cell-key="light.salon_plafond"]')
				?.className,
		).not.toContain("opacity-30");

		fireEvent.pointerUp(document, { clientX: 900, clientY: 900 });
	});

	it("extracts the tile when it is released outside the sections", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		dragTile("Table salon", { x: 40, y: 440 }, { x: 900, y: 900 });

		await waitFor(() => {
			const cards = savedCards();
			expect(
				cards.some(
					(card) =>
						card.type === "light" && card.entityId === "light.table_salon",
				),
			).toBe(true);
			expect(cards.find((card) => card.id === "area-salon")?.entityIds).toEqual(
				["light.salon_plafond"],
			);
		});
		// The ghost and the extract bar are gone once the drop is committed.
		expect(document.querySelector("[data-cell-drag-ghost]")).toBeNull();
		expect(screen.queryByText(/Relâcher ici/)).toBeNull();
	});

	it("extracts the tile onto the dedicated extract bar", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		const handle = tileHandle("Table salon");
		fireEvent.pointerDown(handle, { clientX: 40, clientY: 440, button: 0 });
		fireEvent.pointerMove(document, { clientX: 100, clientY: 350 });
		// Hovering the bar announces the drop before the release.
		const bar = document.querySelector("[data-extract-drop-zone]");
		expect(bar?.className).toContain("border-blue-400");
		fireEvent.pointerUp(document, { clientX: 100, clientY: 350 });

		await waitFor(() => {
			expect(
				savedCards().some(
					(card) =>
						card.type === "light" && card.entityId === "light.table_salon",
				),
			).toBe(true);
		});
	});

	it("moves the tile into the section under the pointer", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		dragTile("Table salon", { x: 40, y: 440 }, { x: 600, y: 620 });

		await waitFor(() => {
			const cards = savedCards();
			expect(
				cards.find((card) => card.id === "area-cuisine")?.entityIds,
			).toEqual(["light.cuisine", "light.table_salon"]);
			expect(cards.find((card) => card.id === "area-salon")?.entityIds).toEqual(
				["light.salon_plafond"],
			);
		});
	});

	it("reorders the tile over another tile of the same section", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		const handle = tileHandle("Table salon");
		fireEvent.pointerDown(handle, { clientX: 40, clientY: 440, button: 0 });
		fireEvent.pointerMove(document, { clientX: 300, clientY: 440 });

		// The tile under the pointer is the one the drop will swap with.
		expect(
			document.querySelector('[data-section-cell-key="light.salon_plafond"]')
				?.className,
		).toContain("ring-2");

		fireEvent.pointerUp(document, { clientX: 300, clientY: 440 });

		await waitFor(() => {
			expect(
				savedCards().find((card) => card.id === "area-salon")?.entityIds,
			).toEqual(["light.salon_plafond", "light.table_salon"]);
		});
	});
});

describe("the tile quick menu", () => {
	beforeEach(() => {
		seedCellWall(
			[cuisineCells],
			[{ i: "area-cuisine", x: 0, y: 0, w: 2, h: 3 }],
		);
		mockCellRects();
	});

	it("opens on a short tap instead of toggling the light", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		tapTile("Cuisine", { x: 500, y: 450 });

		expect(
			await screen.findByRole("heading", { name: "Cuisine" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Sortir sur le tableau de bord" }),
		).toBeInTheDocument();
		// The only section is the one the tile is already in.
		expect(screen.queryByText("Aucune autre section.")).toBeInTheDocument();
	});

	it("opens the same menu from the keyboard", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		fireEvent.keyDown(tileHandle("Cuisine"), { key: "Enter" });

		expect(
			await screen.findByRole("heading", { name: "Cuisine" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Avancer dans la section" }),
		).toBeDisabled();
	});

	it("extracts the last tile and leaves the section standing", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		tapTile("Cuisine", { x: 500, y: 450 });
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Sortir sur le tableau de bord",
			}),
		);

		await waitFor(() => {
			const cards = savedCards();
			const section = cards.find((card) => card.id === "area-cuisine");
			// An empty section is a target to drop a card back into.
			expect(section).toMatchObject({ entityIds: [], entityId: "" });
			expect(
				cards.some(
					(card) => card.type === "light" && card.entityId === "light.cuisine",
				),
			).toBe(true);
		});
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("moves the tile to the other section from the menu", async () => {
		seedCellWall(
			[cuisineCells, salonCells],
			[
				{ i: "area-cuisine", x: 0, y: 0, w: 2, h: 3 },
				{ i: "area-salon", x: 2, y: 0, w: 2, h: 3 },
			],
		);
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		tapTile("Cuisine", { x: 500, y: 450 });
		fireEvent.click(await screen.findByRole("button", { name: "Salon" }));

		await waitFor(() => {
			const cards = savedCards();
			expect(cards.find((card) => card.id === "area-salon")?.entityIds).toEqual(
				["light.table_salon", "light.salon_plafond", "light.cuisine"],
			);
			expect(
				cards.find((card) => card.id === "area-cuisine")?.entityIds,
			).toEqual([]);
		});
	});

	it("reorders the tiles of the section from the menu", async () => {
		seedCellWall(
			[salonCells, cuisineCells],
			[
				{ i: "area-salon", x: 0, y: 0, w: 2, h: 3 },
				{ i: "area-cuisine", x: 2, y: 0, w: 2, h: 3 },
			],
		);
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));

		tapTile("Table salon", { x: 40, y: 440 });
		fireEvent.click(
			await screen.findByRole("button", { name: "Reculer dans la section" }),
		);

		await waitFor(() => {
			expect(
				savedCards().find((card) => card.id === "area-salon")?.entityIds,
			).toEqual(["light.salon_plafond", "light.table_salon"]);
		});
	});

	it("extracts the last tile in the named zones too", async () => {
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: cellEntities,
		});
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
		fireEvent.click(screen.getByRole("button", { name: "zones" }));

		tapTile("Cuisine", { x: 500, y: 450 });
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Sortir sur le tableau de bord",
			}),
		);

		await waitFor(() => {
			const cards = savedCards();
			expect(cards.find((card) => card.id === "area-cuisine")).toMatchObject({
				entityIds: [],
				entityId: "",
			});
			expect(
				cards.some(
					(card) => card.type === "light" && card.entityId === "light.cuisine",
				),
			).toBe(true);
		});
	});
});
