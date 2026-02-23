import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp } from "../../test/render";
import { select } from "../graph/graphSlice";
import { STEPS } from "./steps";

afterEach(() => vi.restoreAllMocks());

// The home page opens on a random entity, which is the graph's center
const CENTER = "a42";
const graph = {
	countries: [],
	edge_counts: {},
	edges: [],
	formats: [],
	genres: [],
	id: CENTER,
	pagination: { page: 1, page_count: 1, page_size: 49, total: 2 },
	styles: [],
	vertices: [
		{ distance: 0, eid: 42, id: CENTER, label: "artist", name: "Björk" },
		{ distance: 1, eid: 7, id: "r7", label: "release", name: "Debut" },
	],
};
const mockApi = () =>
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
		new URL((input as Request).url, "http://localhost").pathname.endsWith(
			"/random/",
		)
			? jsonResponse({
					id: 42,
					index: 0,
					label: "artist",
					name: "Björk",
					url: "/",
				})
			: jsonResponse(graph),
	);

const open = async (url = "/") => {
	mockApi();
	const view = renderApp(url);
	await screen.findByRole("main");
	await vi.waitFor(() =>
		expect(view.store.getState().graph.vertices.length).toBeGreaterThan(0),
	);
	return view;
};
const start = () =>
	userEvent.click(screen.getByRole("button", { name: "Tutorial" }));
const next = () =>
	userEvent.click(screen.getByRole("button", { name: "Next" }));
const titleOf = (title: string) => screen.findByRole("dialog", { name: title });

describe("Tour", () => {
	it("is not on the page until the tutorial button starts it", async () => {
		await open();
		expect(screen.queryByRole("dialog")).toBeNull();
		await start();
		const dialog = await titleOf("The graph");
		expect(within(dialog).getByText(`1 / ${STEPS.length}`)).toBeVisible();
		expect(within(dialog).getByRole("button", { name: "Back" })).toBeDisabled();
	});

	it("goes through the steps with Next and Back, and the arrow keys", async () => {
		await open();
		await start();
		await titleOf("The graph");
		await next();
		await titleOf("A vertex");
		await userEvent.keyboard("{ArrowRight}");
		await titleOf("Search");
		await userEvent.click(screen.getByRole("button", { name: "Back" }));
		await titleOf("A vertex");
		await userEvent.keyboard("{ArrowLeft}");
		await titleOf("The graph");
	});

	it("puts focus on the card, and keeps it there", async () => {
		await open();
		await start();
		const dialog = await titleOf("The graph");
		await vi.waitFor(() =>
			expect(
				within(dialog).getByRole("button", { name: "Next" }),
			).toHaveFocus(),
		);
		await userEvent.tab();
		expect(dialog).toContainElement(document.activeElement as HTMLElement);
		await userEvent.tab({ shift: true });
		await userEvent.tab({ shift: true });
		expect(dialog).toContainElement(document.activeElement as HTMLElement);
	});

	it("ends with Escape or Skip, and again from the first step when restarted", async () => {
		await open();
		await start();
		await titleOf("The graph");
		await userEvent.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		await start();
		await next();
		await titleOf("A vertex");
		await userEvent.click(screen.getByRole("button", { name: "Skip" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		await start();
		await titleOf("The graph");
	});

	it("selects the vertex it describes, for the step on the selection", async () => {
		const { store } = await open();
		await start();
		await titleOf("The graph");
		// Something else is selected, and the step goes back to the center
		store.dispatch(select({ id: "r7", kind: "vertex" }));
		for (const title of ["The graph", "A vertex", "Search", "Random"]) {
			await titleOf(title);
			await next();
		}
		await titleOf("The selection");
		expect(store.getState().graph.selection).toEqual({
			id: CENTER,
			kind: "vertex",
			pinned: false,
		});
	});

	it("shows a step whose target is not on the page, in the middle, and does not go past it", async () => {
		const { container } = await open();
		await start();
		for (const title of [
			"The graph",
			"A vertex",
			"Search",
			"Random",
			"The selection",
		]) {
			await titleOf(title);
			await next();
		}
		// The mock graph has no videos, so there is nothing to light up, but the
		// step is still there, and stays until it is moved on from
		const dialog = await titleOf("Videos");
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(dialog).toBeVisible();
		expect(screen.getByText("6 / 13")).toBeVisible();
		expect(
			container.ownerDocument.querySelector('[data-tour="videos"]'),
		).toBeNull();
		await next();
		await titleOf("The sidebar");
		await userEvent.click(screen.getByRole("button", { name: "Back" }));
		await titleOf("Videos");
	});

	it("opens the sidebar for its steps, and puts it back as it was at the end", async () => {
		const { store } = await open();
		await start();
		for (const title of [
			"The graph",
			"A vertex",
			"Search",
			"Random",
			"The selection",
			"Videos",
			"The sidebar",
		]) {
			await titleOf(title);
			expect(store.getState().ui.sidebarOpen).toBe(false);
			await next();
		}
		await titleOf("Main releases only");
		await vi.waitFor(() => expect(store.getState().ui.sidebarOpen).toBe(true));
		await userEvent.keyboard("{Escape}");
		await vi.waitFor(() => expect(store.getState().ui.sidebarOpen).toBe(false));
	});

	it("holds the filters and years sections open for their steps, and lets go after", async () => {
		await open();
		await start();
		const steps = STEPS.map((step) => step.id);
		const header = (name: string) => screen.getByRole("button", { name });
		for (let i = 0; i < steps.indexOf("filters"); i += 1) await next();
		await titleOf("Filters");
		await vi.waitFor(() =>
			expect(header("Genres")).toHaveAttribute("aria-expanded", "true"),
		);
		await next();
		await titleOf("Years");
		await vi.waitFor(() =>
			expect(header("Years")).toHaveAttribute("aria-expanded", "true"),
		);
		expect(header("Genres")).toHaveAttribute("aria-expanded", "false");
		await next();
		await vi.waitFor(() =>
			expect(header("Years")).toHaveAttribute("aria-expanded", "false"),
		);
	});

	it("goes on through every step to the end, where Done ends it", async () => {
		const { store } = await open();
		await start();
		const titles = STEPS.map((step) => step.title);
		for (const title of titles.slice(0, -1)) {
			await titleOf(title);
			await next();
		}
		await titleOf("About");
		await userEvent.click(screen.getByRole("button", { name: "Done" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(store.getState().tour.active).toBe(false);
	});

	it("starts on the current graph, without leaving it or loading another", async () => {
		const fetch = mockApi();
		const { router, store } = renderApp("/artist/42");
		await vi.waitFor(() => expect(store.getState().graph.id).toBe(CENTER));
		await start();
		await titleOf("The graph");
		expect(router.state.location.pathname).toBe("/artist/42");
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
