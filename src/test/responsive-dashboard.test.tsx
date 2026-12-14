import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddCardDialog } from "@/components/aurora/AddCardDialog";
import { AuroraFabCard } from "@/components/aurora/AuroraFabCard";
import { AuroraRoomSheet } from "@/components/aurora/AuroraRoomSheet";
import {
	conditionLabel,
	DashboardHeaderStatus,
} from "@/components/aurora/DashboardHeaderStatus";
import { EnergyKPICards } from "@/components/aurora/energy/EnergyKPICards";
import { Tile } from "@/components/aurora/primitives/Tile";
import type { EnergyConfig } from "@/lib/energyConfig";
import { createMockEntities } from "@/mocks/mockEntities";
import { Dashboard } from "@/views/Dashboard";
import { DemoDashboard } from "@/views/DemoDashboard";
import { renderAurora } from "./utils/renderAurora";

/** One room with a temperature so the first-run builder seeds an area card. */
const roomEntities = [
	{
		entity_id: "sensor.salon_temperature",
		state: "21.5",
		attributes: { friendly_name: "Salon", device_class: "temperature" },
	},
];

function setViewport(width: number) {
	Object.defineProperty(window, "innerWidth", {
		value: width,
		configurable: true,
		writable: true,
	});
	// jsdom never reports container geometry, so the hook keeps the viewport.
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
		width: 0,
		height: 0,
		top: 0,
		left: 0,
		right: 0,
		bottom: 0,
		x: 0,
		y: 0,
		toJSON: () => ({}),
	} as DOMRect);
}

function gridItemHeight(): string {
	const item = document.querySelector<HTMLElement>(".react-grid-item");
	if (!item) throw new Error("the grid rendered no items");
	return item.style.height;
}

afterEach(() => {
	vi.restoreAllMocks();
	setViewport(1920);
});

describe("responsive dashboard shell", () => {
	it("moves the navigation to a bottom dock below md", () => {
		setViewport(390);
		renderAurora(<Dashboard />, { resetEntities: true, entities: [] });

		const dock = screen.getByRole("button", { name: "Living Room" })
			.parentElement as HTMLElement;
		expect(dock.className).toContain("bottom-3");
		expect(dock.className).toContain("md:left-4");
		// The section under the greeting speaks French, like the rest.
		expect(screen.getByText("Accueil")).toBeInTheDocument();
	});

	it("names weather conditions in French", () => {
		expect(conditionLabel("cloudy")).toBe("Nuageux");
		expect(conditionLabel("partlycloudy")).toBe("Partiellement nuageux");
		expect(conditionLabel("rainy")).toBe("Pluie");
		// An unknown integration condition is passed through, never hidden.
		expect(conditionLabel("ashfall")).toBe("ashfall");
	});

	it("keeps the whole kiosk wall on 1080p and tightens rows on a phone", () => {
		setViewport(1920);
		const { unmount } = renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: roomEntities,
		});
		// A room section is a 2×3 `tall` card: three 142px rows, two gutters.
		// Eight of them, two rows high, fit under the header on 1920×1080.
		expect(gridItemHeight()).toBe("458px");
		unmount();

		setViewport(390);
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: roomEntities,
		});
		expect(gridItemHeight()).toBe("468px");
	});

	it("enables drag handles on phone viewports when edit mode is active", () => {
		setViewport(390);
		renderAurora(<Dashboard />, {
			resetEntities: true,
			entities: roomEntities,
		});

		expect(document.querySelector(".drag-handle")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Edit Layout" }));
		expect(document.querySelector(".drag-handle")).not.toBeNull();
		expect(screen.getByText("Drag cards to rearrange")).toBeInTheDocument();
	});
});

describe("responsive demo shell", () => {
	it("docks the demo navigation and uses phone rows", () => {
		setViewport(390);
		const { unmount } = renderAurora(<DemoDashboard />, {
			resetEntities: true,
			entities: Object.values(createMockEntities()),
		});

		const dock = screen.getByRole("button", { name: "Living Room" })
			.parentElement as HTMLElement;
		expect(dock.className).toContain("bottom-3");
		expect(dock.className).toContain("md:left-4");
		// One feature row: 148px on a phone, 170px on the kiosk.
		expect(gridItemHeight()).toBe("148px");
		unmount();
	});

	it("lifts the floating action button clear of the bottom dock", () => {
		const { container } = renderAurora(
			<AuroraFabCard domain="script" target="script.fake_demo" />,
			{ resetEntities: true, entities: Object.values(createMockEntities()) },
		);

		const fab = container.firstElementChild as HTMLElement;
		expect(fab.className).toContain("bottom-24");
		expect(fab.className).toContain("right-4");
		expect(fab.className).toContain("md:bottom-6");
	});
});

describe("responsive dialogs", () => {
	it("keeps the room sheet inside a phone viewport", () => {
		renderAurora(
			<AuroraRoomSheet
				open
				onOpenChange={() => {}}
				title="Salon"
				entityIds={[]}
			/>,
			{ resetEntities: true, entities: [] },
		);

		const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
		expect(sheet?.className).toContain("w-[calc(100vw-1.5rem)]");
		expect(sheet?.className).toContain("p-4");
	});

	it("keeps the add-card dialog inside a phone viewport", () => {
		renderAurora(
			<AddCardDialog open onOpenChange={() => {}} onAddCard={() => {}} />,
			{ resetEntities: true, entities: [] },
		);

		const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
		expect(dialog?.className).toContain("w-[calc(100vw-1.5rem)]");
		expect(dialog?.innerHTML).toContain("grid-cols-2");
	});
});

describe("responsive status header", () => {
	it("wraps in the page flow and only pins itself from md", () => {
		const { container } = renderAurora(
			<DashboardHeaderStatus
				weatherDialogOpen={false}
				onWeatherDialogOpenChange={() => {}}
				isEditMode={false}
				onResetLayout={() => {}}
				onSaveLayout={() => {}}
			/>,
			{ resetEntities: true, entities: [] },
		);

		const header = container.firstElementChild as HTMLElement;
		expect(header.className).toContain("flex-wrap");
		expect(header.className).toContain("md:fixed");
		expect(header.className).not.toMatch(/(^|\s)fixed(\s|$)/);
	});
});

describe("responsive tiles and energy", () => {
	it("lets a tile shrink below its content on a phone", () => {
		renderAurora(<Tile label="Salon" value="21.5°C" onClick={() => {}} />, {
			resetEntities: true,
			entities: [],
		});

		const tile = screen.getByRole("button", { name: "Salon 21.5°C" });
		expect(tile.className).toContain("min-w-0");
		expect(tile.className).toContain("p-2.5");
		expect(tile.className).toContain("sm:p-3.5");
	});

	it("stacks the four KPI cards in two columns until lg", () => {
		const config: EnergyConfig = {
			gridPowerEntity: "sensor.grid_power",
			gridEnergyEntity: "sensor.grid_energy",
			solarPowerEntity: "sensor.solar_power",
			gasEntity: "sensor.gas",
			deviceEntities: [],
			electricityRate: 0.25,
			gasRate: 0.11,
			currency: "€",
			monthlyBudget: 120,
		};

		const { container } = renderAurora(<EnergyKPICards config={config} />, {
			resetEntities: true,
			entities: [],
		});

		const grid = container.firstElementChild as HTMLElement;
		expect(grid.className).toContain("grid-cols-2");
		expect(grid.className).toContain("lg:grid-cols-4");
	});
});
