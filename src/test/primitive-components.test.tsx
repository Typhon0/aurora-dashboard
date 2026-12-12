import { fireEvent, render, screen } from "@testing-library/react";
import { Lightbulb, Sun } from "lucide-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Chip } from "@/components/aurora/primitives/Chip";
import { RingGauge } from "@/components/aurora/primitives/RingGauge";
import { SectionHeader } from "@/components/aurora/primitives/SectionHeader";
import { Tile } from "@/components/aurora/primitives/Tile";
import { WeatherStrip } from "@/components/aurora/primitives/WeatherStrip";

describe("Tile", () => {
	it("exposes its label and value and fires a tap", () => {
		const onClick = vi.fn();
		render(
			<Tile
				icon={Lightbulb}
				label="Température"
				value="21.4°C"
				onClick={onClick}
			/>,
		);

		fireEvent.click(screen.getByLabelText("Température 21.4°C"));
		expect(onClick).toHaveBeenCalled();
	});

	it("draws a ring only when given one", () => {
		const { rerender } = render(<Tile label="Humidité" value="48%" />);
		expect(screen.queryByText("48")).toBeNull();

		rerender(
			<Tile
				label="Humidité"
				value="48%"
				ring={{ fraction: 0.48, label: "48" }}
			/>,
		);
		expect(screen.getByText("48")).toBeInTheDocument();
	});

	it("is not clickable when disabled", () => {
		const onClick = vi.fn();
		render(<Tile label="Lampe" value="Offline" disabled onClick={onClick} />);
		fireEvent.click(screen.getByLabelText("Lampe Offline"));
		expect(onClick).not.toHaveBeenCalled();
	});
});

describe("RingGauge", () => {
	it("clamps its arc between empty and full", () => {
		const { container, rerender } = render(
			<RingGauge fraction={2} label="99" />,
		);
		const full = container.querySelectorAll("circle")[1];
		expect(full.getAttribute("stroke-dashoffset")).toBe("0");

		rerender(<RingGauge fraction={-1} label="0" />);
		const empty = container.querySelectorAll("circle")[1];
		expect(Number(empty.getAttribute("stroke-dashoffset"))).toBeGreaterThan(0);
	});
});

describe("SectionHeader", () => {
	it("shows the status line and only offers a chevron when it opens", () => {
		const { rerender } = render(
			<SectionHeader
				title="Salon"
				subtitle="Ambiance & chauffage"
				status="Consigne 19°C • planning actif"
			/>,
		);
		expect(screen.getByText("Salon")).toBeInTheDocument();
		expect(
			screen.getByText("Consigne 19°C • planning actif"),
		).toBeInTheDocument();
		expect(screen.queryByRole("button")).toBeNull();

		const onOpen = vi.fn();
		rerender(<SectionHeader title="Salon" onOpen={onOpen} />);
		fireEvent.click(screen.getByRole("button", { name: "Open Salon" }));
		expect(onOpen).toHaveBeenCalled();
	});
});

describe("WeatherStrip", () => {
	it("renders one column per forecast point", () => {
		render(
			<WeatherStrip
				items={[
					{ key: "a", label: "Maint.", icon: Sun, primary: "4°" },
					{ key: "b", label: "12h", icon: Sun, primary: "4°", secondary: "3°" },
				]}
			/>,
		);
		expect(screen.getByText("Maint.")).toBeInTheDocument();
		expect(screen.getByText("12h")).toBeInTheDocument();
		expect(screen.getByText("3°")).toBeInTheDocument();
	});

	it("renders nothing without points", () => {
		const { container } = render(<WeatherStrip items={[]} />);
		expect(container).toBeEmptyDOMElement();
	});
});

describe("Chip", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("fires a long press only after the delay", () => {
		const onLongPress = vi.fn();
		const onClick = vi.fn();
		render(
			<Chip
				icon={Lightbulb}
				label="Absence"
				onClick={onClick}
				onLongPress={onLongPress}
			/>,
		);

		fireEvent.pointerDown(screen.getByRole("button"));
		vi.advanceTimersByTime(200);
		fireEvent.pointerUp(screen.getByRole("button"));
		expect(onClick).toHaveBeenCalledTimes(1);
		expect(onLongPress).not.toHaveBeenCalled();

		fireEvent.pointerDown(screen.getByRole("button"));
		vi.advanceTimersByTime(600);
		expect(onLongPress).toHaveBeenCalledTimes(1);
	});
});
