import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findTitle, jsonResponse, renderApp } from "../../test/render";
import { selectHighlightedEntities } from "../graph/highlightedEntities";

afterEach(() => vi.restoreAllMocks());

const ui = {
	loading: false,
	sidebarOpen: true,
	snackbar: { message: "", open: false },
};

// Rock on the center and one neighbor, Jazz on the other neighbor
const locality = {
	countries: [],
	edge_counts: { "Member Of": 1, Released: 5 },
	// Released twice, and an Includes between the neighbors. The center also has
	// Member Of edges, but none of them are in this graph.
	edges: [
		{ direction: 1, name: "Released", that_id: "r7", this_id: "a42" },
		{ direction: 1, name: "Released", that_id: "r8", this_id: "a42" },
		{ direction: 1, name: "Includes", that_id: "r8", this_id: "r7" },
	],
	formats: ["CD"],
	genres: ["Jazz", "Pop", "Rock"],
	id: "a42",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 2 },
	styles: [],
	vertices: [
		{
			country: "IS",
			distance: 0,
			eid: 42,
			formats: ["CD"],
			genres: ["Rock"],
			id: "a42",
			label: "artist",
			name: "Björk",
			year: 1965,
		},
		{
			country: "IS",
			distance: 1,
			eid: 7,
			genres: ["Pop", "Rock"],
			id: "r7",
			label: "release",
			name: "Debut",
			year: 1993,
		},
		{
			country: "GB",
			distance: 1,
			eid: 8,
			genres: ["Jazz"],
			id: "r8",
			label: "release",
			name: "X",
			year: 1999,
		},
	],
};

const mockApi = () =>
	vi
		.spyOn(globalThis, "fetch")
		.mockImplementation(async () => jsonResponse(locality));

const requestedUrl = (fetch: ReturnType<typeof vi.spyOn>, call: number) =>
	String((fetch.mock.calls[call][0] as Request).url);

const chip = (name: string) => screen.getByRole("button", { name });
const header = (name: RegExp) => screen.getByRole("button", { name });
/** The icon on a chip's right, which toggles its filter: a funnel, or a cross once it is on */
const filterIcon = (name: string) =>
	within(chip(name)).getByTestId(/^(FilterList|Cancel)Icon$/);
const badgeOf = (name: string) => chip(name).closest(".MuiBadge-root");

describe("SideBar filters", () => {
	it("is collapsed until opened, with counts and a star on the center's values", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		expect(screen.queryByRole("button", { name: "Rock" })).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: /^Genres/ }));
		expect(badgeOf("Rock")).toHaveTextContent("2");
		expect(badgeOf("Pop")).toHaveTextContent("1");
		expect(
			within(chip("Rock")).getByTestId("StarRateRoundedIcon"),
		).toBeVisible();
		expect(
			within(chip("Jazz")).queryByTestId("StarRateRoundedIcon"),
		).toBeNull();
		expect(chip("Rock")).toHaveAttribute("aria-pressed", "false");
	});

	it("shows what the URL selects, even when the graph no longer has it", async () => {
		mockApi();
		renderApp("/artist/42?genres=Rock&genres=Blues", { ui });
		await findTitle("Björk");
		// Open already, because something is selected
		expect(chip("Rock")).toHaveAttribute("aria-pressed", "true");
		expect(chip("Blues")).toHaveAttribute("aria-pressed", "true");
		expect(badgeOf("Blues")).toHaveTextContent("0");
		expect(within(header(/^Genres/)).getByTestId("MoreIcon")).toBeVisible();
	});

	it("passes filters from the URL to the API, repeated and sorted", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?page=2&styles=Pop+Rock&genres=Rock&genres=Jazz", {
			ui,
		});
		await findTitle("Björk");
		const url = requestedUrl(fetch, 0);
		expect(url).toContain("genres=Jazz&genres=Rock");
		expect(url).toContain("styles=Pop+Rock");
		expect(url).toContain("page=2");
	});

	it("refetches with a value added, and starts again at the first page", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?page=2&genres=Rock", { ui });
		await findTitle("Björk");
		await userEvent.click(filterIcon("Jazz"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).toContain("genres=Jazz&genres=Rock");
		expect(url).toContain("page=1");
		// The chip follows the URL, which changes when the navigation's loader is done
		await vi.waitFor(() =>
			expect(chip("Jazz")).toHaveAttribute("aria-pressed", "true"),
		);
	});

	it("refetches with a value removed", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?genres=Rock&genres=Jazz", { ui });
		await findTitle("Björk");
		await userEvent.click(filterIcon("Rock"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).toContain("genres=Jazz");
		expect(url).not.toContain("Rock");
	});

	it("clears a category without touching the others", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?genres=Rock&genres=Jazz&formats=CD", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: "Clear genres" }));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).not.toContain("genres");
		expect(url).toContain("formats=CD");
		// The button follows the URL, which changes when the navigation's loader is done
		await vi.waitFor(() =>
			expect(screen.queryByRole("button", { name: "Clear genres" })).toBeNull(),
		);
	});
});

describe("SideBar countries, labels and roles", () => {
	it("counts countries by vertex and stars the center's", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Countries/ }));
		expect(badgeOf("IS")).toHaveTextContent("2");
		expect(badgeOf("GB")).toHaveTextContent("1");
		expect(within(chip("IS")).getByTestId("StarRateRoundedIcon")).toBeVisible();
		expect(within(chip("GB")).queryByTestId("StarRateRoundedIcon")).toBeNull();
	});

	it("always offers every label, capitalized, and sends it in lowercase", async () => {
		const fetch = mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Labels/ }));
		expect(badgeOf("Release")).toHaveTextContent("2");
		expect(badgeOf("Artist")).toHaveTextContent("1");
		expect(badgeOf("Track")).toHaveTextContent("0");
		expect(
			within(chip("Artist")).getByTestId("StarRateRoundedIcon"),
		).toBeVisible();
		await userEvent.click(filterIcon("Release"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).toContain("labels=release");
	});

	it("drops labels the API would not accept", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?labels=release&labels=nope", { ui });
		await findTitle("Björk");
		const url = requestedUrl(fetch, 0);
		expect(url).toContain("labels=release");
		expect(url).not.toContain("nope");
	});

	it("counts roles among the loaded edges, starring the center's", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(header(/^Roles/));
		expect(badgeOf("Released")).toHaveTextContent("2");
		expect(badgeOf("Includes")).toHaveTextContent("1");
		expect(
			within(chip("Released")).getByTestId("StarRateRoundedIcon"),
		).toBeVisible();
		expect(
			within(chip("Includes")).queryByTestId("StarRateRoundedIcon"),
		).toBeNull();
	});

	it("suggests the center's roles that are missing from the graph", async () => {
		const fetch = mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(header(/^Roles/));
		expect(badgeOf("Member Of")).toHaveTextContent("?");
		expect(
			within(chip("Member Of")).getByTestId("StarRateRoundedIcon"),
		).toBeVisible();
		await userEvent.click(filterIcon("Member Of"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).toContain("roles=Member+Of");
		// Selected now, so no longer a suggestion. The page draws it a moment after
		// the request goes out, so wait for it rather than look at once.
		await vi.waitFor(() => {
			expect(chip("Member Of")).toHaveAttribute("aria-pressed", "true");
			expect(badgeOf("Member Of")).toHaveTextContent("0");
		});
	});
});

describe("SideBar layout", () => {
	// The list of chips that a chip is in, and the divider above it
	const listOf = (name: string) =>
		chip(name).closest(".MuiBadge-root")?.parentElement as HTMLElement;

	it("puts selected, unselected and suggested chips in separate lists, each under a divider", async () => {
		mockApi();
		renderApp("/artist/42?roles=Includes", { ui });
		await findTitle("Björk");
		const [selected, unselected, suggested] = [
			listOf("Includes"),
			listOf("Released"),
			listOf("Member Of"),
		];
		expect(new Set([selected, unselected, suggested]).size).toBe(3);
		for (const list of [selected, unselected, suggested]) {
			expect(list.previousElementSibling?.tagName).toBe("HR");
		}
		// In that order
		expect(
			selected.compareDocumentPosition(unselected) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			unselected.compareDocumentPosition(suggested) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		// The clear chip joins the selected ones
		expect(
			within(selected).getByRole("button", { name: "Clear roles" }),
		).toHaveTextContent("Clear Filters");
	});

	it("sorts the chips in each list alphabetically, not by count", async () => {
		mockApi();
		renderApp("/artist/42?genres=Rock&genres=Blues&roles=Includes", { ui });
		await findTitle("Björk");
		const labels = (list: HTMLElement) =>
			within(list)
				.getAllByRole("button")
				.map((button) => button.textContent);
		// Rock has the highest count, and sorts last
		expect(labels(listOf("Rock"))).toEqual(["Blues", "Rock", "Clear Filters"]);
		expect(labels(listOf("Jazz"))).toEqual(["Jazz", "Pop"]);
		// Suggested roles too
		expect(labels(listOf("Member Of"))).toEqual(["Member Of"]);
	});

	it("wraps the clear chip like the others, so that they line up", async () => {
		mockApi();
		renderApp("/artist/42?genres=Rock", { ui });
		await findTitle("Björk");
		const wrapper = (name: string) =>
			screen.getByRole("button", { name }).parentElement as HTMLElement;
		const clear = wrapper("Clear genres");
		expect(clear.className).toBe(wrapper("Rock").className);
		expect(clear.parentElement).toBe(wrapper("Rock").parentElement);
	});

	it("has no list for an empty group", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(header(/^Genres/));
		// Nothing selected, so every chip shares the one list
		expect(listOf("Rock")).toBe(listOf("Jazz"));
		expect(screen.queryByRole("button", { name: "Clear genres" })).toBeNull();
	});

	it("strikes through the title of a section with nothing in it", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		// No styles in the graph, but there are genres and years to fill in
		expect(screen.getByText("Styles")).toHaveStyle(
			"text-decoration: line-through",
		);
		expect(screen.getByText("Genres")).toHaveStyle("text-decoration: none");
		expect(screen.getByText("Years")).toHaveStyle("text-decoration: none");
	});

	it("marks sections that have a selection", async () => {
		mockApi();
		renderApp("/artist/42?genres=Rock", { ui });
		await findTitle("Björk");
		expect(within(header(/^Genres/)).getByTestId("MoreIcon")).toBeVisible();
		expect(within(header(/^Formats/)).queryByTestId("MoreIcon")).toBeNull();
	});

	it("toggles from either the chip or its icon", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?genres=Rock", { ui });
		await findTitle("Björk");
		await userEvent.click(within(chip("Rock")).getByTestId("CancelIcon"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).not.toContain("Rock");
		await userEvent.click(within(chip("Jazz")).getByTestId("FilterListIcon"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
		expect(requestedUrl(fetch, 2)).toContain("genres=Jazz");
	});
});

describe("SideBar years", () => {
	const startField = () => screen.getByRole("spinbutton", { name: "From" });
	const endField = () => screen.getByRole("spinbutton", { name: "To" });

	it("shows the loaded years as hints when nothing is selected", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Years/ }));
		expect(startField()).toHaveValue(null);
		expect(startField()).toHaveAttribute("placeholder", "1965");
		expect(endField()).toHaveAttribute("placeholder", "1999");
	});

	it("shows the range from the URL and sends it to the API", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?years=1990:1999", { ui });
		await findTitle("Björk");
		expect(startField()).toHaveValue(1990);
		expect(endField()).toHaveValue(1999);
		expect(within(header(/^Years/)).getByTestId("MoreIcon")).toBeVisible();
		expect(requestedUrl(fetch, 0)).toContain("years=1990%3A1999");
	});

	it("applies an edit on Enter, starting again at the first page", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?page=2", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Years/ }));
		await userEvent.type(startField(), "1990");
		// Typing alone does not refetch
		expect(fetch).toHaveBeenCalledTimes(1);
		await userEvent.keyboard("{Enter}");
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).toContain("years=1990%3A");
		expect(url).toContain("page=1");
	});

	it("applies an edit when focus leaves the fields", async () => {
		const fetch = mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Years/ }));
		await userEvent.type(endField(), "1980");
		await userEvent.click(document.body);
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).toContain("years=%3A1980");
	});

	it("swaps ends given in the wrong order", async () => {
		const fetch = mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Years/ }));
		await userEvent.type(startField(), "1999");
		await userEvent.type(endField(), "1990{Enter}");
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).toContain("years=1990%3A1999");
	});

	it("clears the range", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?years=1990:1999&genres=Rock", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: "Clear years" }));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).not.toContain("years");
		expect(url).toContain("genres=Rock");
	});

	it("ignores a malformed range", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?years=soon", { ui });
		await findTitle("Björk");
		expect(requestedUrl(fetch, 0)).not.toContain("years");
	});
});

describe("SideBar graph limits", () => {
	const slider = (name: string) => screen.getByRole("slider", { name });

	it("has a section at the bottom, with a slider for each limit, at the defaults", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		const headers = screen
			.getAllByRole("button", { expanded: false })
			.map((button) => button.textContent);
		expect(headers.at(-1)).toBe("Graph");
		await userEvent.click(screen.getByRole("button", { name: /^Graph/ }));
		expect(slider("Total vertices")).toHaveValue("500");
		expect(slider("Total vertices")).toHaveAttribute("aria-valuemin", "5");
		expect(slider("Total vertices")).toHaveAttribute("aria-valuemax", "1000");
		expect(slider("Center neighbors per page")).toHaveValue("50");
		expect(slider("Center neighbors per page")).toHaveAttribute(
			"aria-valuemax",
			"250",
		);
		expect(slider("Neighbors per vertex")).toHaveValue("10");
		expect(slider("Neighbors per vertex")).toHaveAttribute(
			"aria-valuemax",
			"50",
		);
	});

	it("shows the limits from the URL and sends them to the API", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?center_limit=20&neighbor_limit=7&total_limit=300", {
			ui,
		});
		await findTitle("Björk");
		// Open already, because something is not the default
		expect(slider("Total vertices")).toHaveValue("300");
		expect(slider("Center neighbors per page")).toHaveValue("20");
		expect(slider("Neighbors per vertex")).toHaveValue("7");
		expect(within(header(/^Graph/)).getByTestId("MoreIcon")).toBeVisible();
		const url = requestedUrl(fetch, 0);
		expect(url).toContain("center_limit=20");
		expect(url).toContain("neighbor_limit=7");
		expect(url).toContain("total_limit=300");
	});

	it("leaves the defaults out of the request, and ignores a limit out of range", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?center_limit=4&total_limit=500", { ui });
		await findTitle("Björk");
		expect(requestedUrl(fetch, 0)).not.toContain("_limit");
	});

	it("applies a value when the slider is released, not while it moves", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?page=2", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Graph/ }));
		const thumb = slider("Neighbors per vertex");
		// Dragging: the thumb moves, and nothing is fetched
		fireEvent.mouseDown(thumb, { clientX: 0 });
		fireEvent.change(thumb, { target: { value: "20" } });
		expect(fetch).toHaveBeenCalledTimes(1);
		// Releasing
		fireEvent.mouseUp(document.body);
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).toContain("neighbor_limit=20");
		expect(url).toContain("page=1");
	});

	it("lowers the center limit with the total, and the neighbor limit with the center", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?center_limit=8&neighbor_limit=7", { ui });
		await findTitle("Björk");
		slider("Total vertices").focus();
		await userEvent.keyboard("{Home}");
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		const url = requestedUrl(fetch, 1);
		expect(url).toContain("total_limit=5");
		expect(url).toContain("center_limit=5");
		expect(url).toContain("neighbor_limit=5");
		await vi.waitFor(() => {
			expect(slider("Total vertices")).toHaveValue("5");
			expect(slider("Center neighbors per page")).toHaveValue("5");
			expect(slider("Neighbors per vertex")).toHaveValue("5");
		});
	});

	it("puts back a value that the others clamp away", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?center_limit=10", { ui });
		await findTitle("Björk");
		slider("Neighbors per vertex").focus();
		await userEvent.keyboard("{End}");
		// More neighbors than the center has, which is as many as it has already:
		// nothing to fetch, back where it was
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.waitFor(() =>
			expect(slider("Neighbors per vertex")).toHaveValue("10"),
		);
	});

	it("applies a keyboard change at once, and drops a value that is the default", async () => {
		const fetch = mockApi();
		renderApp("/artist/42?neighbor_limit=11", { ui });
		await findTitle("Björk");
		slider("Neighbors per vertex").focus();
		await userEvent.keyboard("{ArrowLeft}");
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).not.toContain("neighbor_limit");
	});
});

describe("SideBar hover highlighting", () => {
	const open = async () => {
		const fetch = mockApi();
		const view = renderApp("/artist/42", { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: /^Genres/ }));
		return { fetch, ...view };
	};
	const lit = (store: Awaited<ReturnType<typeof open>>["store"]) =>
		selectHighlightedEntities(store.getState());

	it("lights up what has a hovered chip's value, until the pointer leaves", async () => {
		const { fetch, router, store } = await open();
		expect(lit(store).vertexIds).toEqual([]);
		await userEvent.hover(chip("Jazz"));
		expect(lit(store).vertexIds).toEqual(["r8"]);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(router.state.location.search).toBe("");
		await userEvent.unhover(chip("Jazz"));
		expect(lit(store).vertexIds).toEqual([]);
	});

	it("follows the pointer from one chip to the next", async () => {
		const { store } = await open();
		await userEvent.hover(chip("Jazz"));
		await userEvent.hover(chip("Rock"));
		expect(store.getState().highlightPreview).toEqual({
			category: "genres",
			value: "Rock",
		});
	});

	it("is shown for keyboard focus, and dropped with it", async () => {
		const { store } = await open();
		chip("Jazz").focus();
		expect(store.getState().highlightPreview?.value).toBe("Jazz");
		chip("Jazz").blur();
		expect(store.getState().highlightPreview).toBeNull();
	});

	it("leaves clicking to the filter: the chip toggles it, and the icon too", async () => {
		const { fetch } = await open();
		await userEvent.click(chip("Jazz"));
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).toContain("genres=Jazz");
	});
});

describe("SideBar operator switch", () => {
	const open = async (url: string, section: RegExp) => {
		const fetch = mockApi();
		const view = renderApp(url, { ui });
		await findTitle("Björk");
		await userEvent.click(screen.getByRole("button", { name: section }));
		return { fetch, ...view };
	};
	const toggle = () => screen.getByRole("switch", { name: "Match all" });

	it.each([
		["formats", /^Formats/],
		["styles", /^Styles/],
	])("has a switch for %s that starts off", async (_name, section) => {
		await open("/artist/42", section);
		expect(toggle()).not.toBeChecked();
	});

	it("has none for the other sections", async () => {
		await open("/artist/42", /^Genres/);
		expect(screen.queryByRole("switch")).toBeNull();
	});

	it("is on when the URL says so", async () => {
		await open("/artist/42?formats_op=and", /^Formats/);
		expect(toggle()).toBeChecked();
	});

	it.each([
		["formats", /^Formats/],
		["styles", /^Styles/],
	])(
		"sets %s_op in the URL, and asks the API for it",
		async (name, section) => {
			const { fetch, router } = await open("/artist/42", section);
			await userEvent.click(toggle());
			await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
			expect(router.state.location.search).toBe(`?${name}_op=and`);
			expect(requestedUrl(fetch, 1)).toContain(`${name}_op=and`);
			// Click it again only once the page shows it on: it flips what it shows,
			// and until it is redrawn that is still off
			await vi.waitFor(() => expect(toggle()).toBeChecked());
			await userEvent.click(toggle());
			// Back to the first request, which is cached
			await vi.waitFor(() => expect(router.state.location.search).toBe(""));
			await vi.waitFor(() => expect(toggle()).not.toBeChecked());
		},
	);

	it("does not ask for the other category's operator", async () => {
		const { fetch } = await open("/artist/42", /^Formats/);
		await userEvent.click(toggle());
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(requestedUrl(fetch, 1)).not.toContain("styles_op");
	});

	it("starts over at the first page", async () => {
		const { fetch, router } = await open("/artist/42?page=2", /^Formats/);
		await userEvent.click(toggle());
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(router.state.location.search).not.toContain("page");
	});

	it("does not stop an empty section from being struck through", async () => {
		mockApi();
		renderApp("/artist/42", { ui });
		await findTitle("Björk");
		expect(screen.getByText("Styles")).toHaveStyle(
			"text-decoration: line-through",
		);
	});
});

describe("SideBar main releases only", () => {
	const open = async (url = "/artist/42") => {
		const fetch = mockApi();
		const view = renderApp(url, { ui });
		await findTitle("Björk");
		return { fetch, ...view };
	};
	const box = () =>
		screen.getByRole("checkbox", { name: "Main releases only" });

	it("is checked to start, and the request leaves it to the default", async () => {
		const { fetch } = await open();
		expect(box()).toBeChecked();
		expect(requestedUrl(fetch, 0)).not.toContain("main_releases_only");
	});

	it("is unchecked when the URL says false", async () => {
		const { fetch } = await open("/artist/42?main_releases_only=false");
		expect(box()).not.toBeChecked();
		expect(requestedUrl(fetch, 0)).toContain("main_releases_only=false");
	});

	it("puts false in the URL and the request when unchecked, and takes it out when checked", async () => {
		const { fetch, router } = await open();
		await userEvent.click(box());
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(router.state.location.search).toBe("?main_releases_only=false");
		expect(requestedUrl(fetch, 1)).toContain("main_releases_only=false");
		// Click it again only once the page shows it off, which is a redraw after the URL
		await vi.waitFor(() => expect(box()).not.toBeChecked());
		await userEvent.click(box());
		await vi.waitFor(() => expect(router.state.location.search).toBe(""));
		await vi.waitFor(() => expect(box()).toBeChecked());
	});

	it("starts over at the first page", async () => {
		const { fetch, router } = await open("/artist/42?page=2");
		await userEvent.click(box());
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(router.state.location.search).not.toContain("page");
	});
});
