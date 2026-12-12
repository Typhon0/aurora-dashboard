import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { AuroraCarView } from "@/components/aurora/AuroraCarView";
import { renderAurora } from "./utils/renderAurora";

it("asks for a vehicle card when nothing is linked", () => {
	renderAurora(<AuroraCarView onClose={() => {}} />);

	expect(
		screen.getByText("No vehicle linked. Add a Vehicle card first."),
	).toBeInTheDocument();
	expect(screen.getByRole("button", { name: /Dashboard/ })).toBeInTheDocument();
});
