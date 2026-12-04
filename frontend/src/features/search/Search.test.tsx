import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp } from "../../test/render";

afterEach(() => vi.restoreAllMocks());

describe("Search", () => {
	it("shows the year of releases and tracks in the results", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			jsonResponse({
				results: [
					{ id: 1, index: 0, label: "artist", name: "Björk", url: "/" },
					{
						id: 3,
						index: 0,
						label: "release",
						name: "Debut",
						url: "/",
						year: 1993,
					},
					{
						id: 3,
						index: 4,
						label: "track",
						name: "Venus as a Boy",
						release_name: "Debut",
						url: "/",
						year: 1993,
					},
					{ id: 9, index: 0, label: "release", name: "Mystery", url: "/" },
				],
			}),
		);
		renderApp("/nope");
		await userEvent.type(
			screen.getByRole("combobox", { name: "Search" }),
			"bjork",
		);
		expect(await screen.findByText("(1993)")).toBeInTheDocument();
		expect(screen.getByText(/\(1993\) Debut/)).toBeInTheDocument();
		expect(screen.getByText("(unknown)")).toBeInTheDocument();
	});
});
