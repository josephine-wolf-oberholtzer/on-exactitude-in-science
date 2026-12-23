import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { findTitle, jsonResponse, renderApp } from "../../test/render";

// Double-clicking is the canvas's, which jsdom cannot draw: what it is told is tested here
const canvas = vi.hoisted(() => ({
	open: undefined as ((id: string) => void) | undefined,
}));
vi.mock("./GraphCanvas", () => ({
	GraphCanvas: (props: { onOpenVertex?: (id: string) => void }) => {
		canvas.open = props.onOpenVertex;
		return null;
	},
}));

afterEach(() => vi.restoreAllMocks());

const locality: LocalityResponse = {
	countries: [],
	edge_counts: {},
	edges: [],
	formats: [],
	genres: [],
	id: "a42",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
	styles: [],
	vertices: [
		{
			child_count: 3,
			distance: 0,
			eid: 42,
			id: "a42",
			label: "artist",
			name: "Björk",
		},
		{ distance: 1, eid: 7, id: "r7", label: "release", name: "Debut" },
		{
			distance: 1,
			eid: 7,
			id: "t7-3",
			index: 3,
			label: "track",
			name: "Human Behaviour",
		},
	],
};

const open = async (url: string, id: string) => {
	vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
		jsonResponse(locality),
	);
	const view = renderApp(url);
	await findTitle("Björk");
	act(() => canvas.open?.(id));
	return view.router;
};

describe("opening a vertex", () => {
	it("goes to its locality", async () => {
		const router = await open("/artist/42", "r7");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/release/7"),
		);
	});

	it("addresses a track by its release and its index", async () => {
		const router = await open("/artist/42", "t7-3");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/release/7/track/3"),
		);
	});

	it("carries the filters along, but not the page", async () => {
		const router = await open("/artist/42?genres=Rock&page=2", "r7");
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/release/7"),
		);
		expect(router.state.location.search).toBe("?genres=Rock");
	});

	it("ignores a vertex that is not there", async () => {
		const router = await open("/artist/42", "nope");
		expect(router.state.location.pathname).toBe("/artist/42");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});
});
