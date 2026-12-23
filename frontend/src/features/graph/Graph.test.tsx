import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { findTitle, jsonResponse, renderApp } from "../../test/render";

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
	],
};

const requestedUrl = (fetch: ReturnType<typeof vi.spyOn>) =>
	String((fetch.mock.calls[0][0] as Request).url);

describe("Graph", () => {
	it("loads the center and its neighbors into the store", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => jsonResponse(locality));
		const { store } = renderApp("/artist/42");
		await findTitle("Björk");
		expect(store.getState().graph.vertices).toHaveLength(2);
		expect(requestedUrl(fetch)).toContain(
			"/locality/?eid=42&index=0&label=artist&page=1",
		);
		expect(store.getState().graph.id).toBe("a42");
		expect(store.getState().ui.loading).toBe(false);
	});

	it("titles the tab with the center's name, and puts the site's title back on leaving", async () => {
		document.title = "On Exactitude in Science";
		vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
			jsonResponse(locality),
		);
		const { router } = renderApp("/artist/42");
		await findTitle("Björk");
		await act(() => router.navigate("/random/nope"));
		await waitFor(() =>
			expect(document.title).toBe("On Exactitude in Science"),
		);
	});

	it("shows no list or heading over the graph, which is for the graph", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
			jsonResponse(locality),
		);
		renderApp("/artist/42");
		await findTitle("Björk");
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
		expect(screen.queryByText("Debut")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("heading", { name: "Björk" }),
		).not.toBeInTheDocument();
	});

	it("pages through a graph that has more than one page", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
			jsonResponse({
				...locality,
				pagination: { page: 1, page_count: 3, page_size: 1, total: 3 },
			}),
		);
		const { router } = renderApp("/artist/42");
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /page 2/i }));
		await waitFor(() => expect(router.state.location.search).toBe("?page=2"));
	});

	it("loads a track from its release URL", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => jsonResponse(locality));
		renderApp("/release/42/track/9");
		await findTitle("Björk");
		expect(requestedUrl(fetch)).toContain(
			"/locality/?eid=42&index=9&label=track&page=1",
		);
	});

	it("passes the page along", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => jsonResponse(locality));
		renderApp("/artist/42?page=3");
		await findTitle("Björk");
		expect(requestedUrl(fetch)).toContain("page=3");
	});

	it("shows the loading overlay while the request is in flight", async () => {
		let respond: (response: Response) => void = () => {};
		vi.spyOn(globalThis, "fetch").mockReturnValue(
			new Promise((resolve) => {
				respond = resolve;
			}),
		);
		const { store } = renderApp("/artist/42");
		expect(await screen.findByLabelText("Loading")).toBeVisible();
		expect(store.getState().ui.loading).toBe(true);
		respond(jsonResponse(locality));
		await findTitle("Björk");
		expect(store.getState().ui.loading).toBe(false);
	});

	it("opens a snackbar and keeps the previous graph on failure", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
			jsonResponse({ detail: "No artist 42" }, 404),
		);
		const { store } = renderApp("/artist/42", {
			graph: { ...locality, selection: null },
		});
		expect(await screen.findByText("No artist 42")).toBeInTheDocument();
		expect(store.getState().graph.id).toBe("a42");
		expect(store.getState().ui.loading).toBe(false);
	});

	it("rejects a track outside of its release URL without calling the API", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		renderApp("/track/42");
		expect(await screen.findByText(/not a valid entity/i)).toBeInTheDocument();
		expect(fetch).not.toHaveBeenCalled();
	});

	it("rejects an unknown label without calling the API", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		renderApp("/nope/42");
		expect(await screen.findByText(/not a valid entity/i)).toBeInTheDocument();
		expect(fetch).not.toHaveBeenCalled();
	});

	it("rejects a non-numeric ID without calling the API", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		renderApp("/artist/abc");
		expect(await screen.findByText(/not a valid entity/i)).toBeInTheDocument();
		expect(fetch).not.toHaveBeenCalled();
	});
});
