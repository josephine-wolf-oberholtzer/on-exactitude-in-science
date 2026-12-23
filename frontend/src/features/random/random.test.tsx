import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { findTitle, jsonResponse, renderApp } from "../../test/render";

afterEach(() => vi.restoreAllMocks());

const locality = (name: string) => ({
	countries: [],
	edge_counts: {},
	edges: [],
	formats: [],
	genres: [],
	id: "a42",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
	styles: [],
	vertices: [{ distance: 0, eid: 42, id: "a42", label: "artist", name }],
});

const entity = (label: string, id = 42, index = 0) => ({
	id,
	index,
	label,
	name: "Whoever",
	url: "/",
});

/**
 * Answer /random/ with the given response and /locality/ with a graph.
 */
const mockApi = (random: Response | (() => Response)) =>
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const url = new URL((input as Request).url, "http://localhost");
		if (url.pathname.endsWith("/random/")) {
			return typeof random === "function" ? random() : random.clone();
		}
		return jsonResponse(locality("Björk"));
	});

const urls = (fetch: MockInstance<typeof globalThis.fetch>) =>
	fetch.mock.calls.map(([input]) => String((input as Request).url));

describe("random routes", () => {
	it("asks for a random entity of any label, then redirects to it", async () => {
		const fetch = mockApi(jsonResponse(entity("artist")));
		renderApp("/random");
		await findTitle("Björk");
		expect(urls(fetch)[0]).toMatch(/\/random\/\??$/);
		expect(urls(fetch)[1]).toContain("/locality/?eid=42&index=0&label=artist");
	});

	it("passes the label along", async () => {
		const fetch = mockApi(jsonResponse(entity("release")));
		renderApp("/random/release");
		await findTitle("Björk");
		expect(urls(fetch)[0]).toContain("/random/?label=release");
		expect(urls(fetch)[1]).toContain("label=release");
	});

	it("asks for any release or track, not only main ones, when the toggle is off", async () => {
		const fetch = mockApi(jsonResponse(entity("release")));
		renderApp("/random/release?main_releases_only=false");
		await findTitle("Björk");
		expect(urls(fetch)[0]).toContain("main_releases_only=false");
		// Still carried on to the entity
		expect(urls(fetch)[1]).toContain("main_releases_only=false");
	});

	it("leaves main_releases_only out of the request when the toggle is on", async () => {
		const fetch = mockApi(jsonResponse(entity("release")));
		renderApp("/random/release");
		await findTitle("Björk");
		expect(urls(fetch)[0]).not.toContain("main_releases_only");
	});

	it("redirects a track to its release's track route", async () => {
		const fetch = mockApi(jsonResponse(entity("track", 42, 9)));
		renderApp("/random/track");
		await findTitle("Björk");
		expect(urls(fetch)[1]).toContain("/locality/?eid=42&index=9&label=track");
	});

	it("does not reuse a cached answer", async () => {
		let count = 0;
		const fetch = mockApi(() => jsonResponse(entity("artist", 40 + ++count)));
		renderApp("/random");
		await findTitle("Björk");
		// Click Random in the search bar
		await userEvent.click(screen.getByRole("button", { name: "Random" }));
		await vi.waitFor(() =>
			expect(
				urls(fetch).filter((url) => url.includes("/random/")),
			).toHaveLength(2),
		);
		await vi.waitFor(() => expect(urls(fetch).at(-1)).toContain("eid=42&"));
	});

	it("carries filters through to the entity without filtering the pick", async () => {
		const fetch = mockApi(jsonResponse(entity("artist")));
		renderApp("/random/artist?genres=Rock&years=1990:1999&page=3");
		await findTitle("Björk");
		expect(urls(fetch)[0]).not.toContain("genres");
		expect(urls(fetch)[0]).not.toContain("years");
		expect(urls(fetch)[1]).toContain("genres=Rock");
		expect(urls(fetch)[1]).toContain("years=1990%3A1999");
		expect(urls(fetch)[1]).toContain("page=1");
	});

	it("opens a snackbar when there is nothing to find", async () => {
		mockApi(jsonResponse({ detail: "No vertices found" }, 404));
		const { store } = renderApp("/random/artist");
		expect(await screen.findByText("No vertices found")).toBeInTheDocument();
		expect(screen.getByText(/no random entity found/i)).toBeInTheDocument();
		expect(store.getState().ui.loading).toBe(false);
	});

	it("rejects an unknown label without calling the API", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		renderApp("/random/nope");
		expect(await screen.findByText(/not a valid entity/i)).toBeInTheDocument();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("the home page", () => {
	it("redirects to a random entity, of any label", async () => {
		const fetch = mockApi(jsonResponse(entity("artist")));
		const { router } = renderApp("/");
		await findTitle("Björk");
		expect(urls(fetch)[0]).toMatch(/\/random\/\??$/);
		expect(router.state.location.pathname).toBe("/artist/42");
	});
});

describe("Random button", () => {
	it("goes to /random for Any", async () => {
		const fetch = mockApi(jsonResponse(entity("artist")));
		renderApp("/artist/41");
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: "Random" }));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
		expect(urls(fetch)[1]).toMatch(/\/random\/\??$/);
	});

	it("keeps the current filters", async () => {
		const fetch = mockApi(jsonResponse(entity("artist")));
		renderApp("/artist/41?genres=Rock&page=2");
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: "Random" }));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
		expect(urls(fetch)[1]).not.toContain("genres");
		expect(urls(fetch)[2]).toContain("genres=Rock");
		expect(urls(fetch)[2]).toContain("page=1");
	});

	it("goes to /random/:label for the selected type", async () => {
		const fetch = mockApi(jsonResponse(entity("company")));
		renderApp("/artist/41");
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("combobox", { name: "Type" }));
		await userEvent.click(screen.getByRole("option", { name: "Company" }));
		await userEvent.click(screen.getByRole("button", { name: "Random" }));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
		expect(urls(fetch)[1]).toContain("/random/?label=company");
	});
});
