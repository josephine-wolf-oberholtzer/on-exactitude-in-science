import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, renderApp } from "../../test/render";

afterEach(() => vi.restoreAllMocks());

describe("Search", () => {
	it("shows the year, release title and position of releases and tracks in the results", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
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
						artists: "Björk",
						position: "A2",
						title: "Debut",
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
		expect(await screen.findByText("1993")).toBeInTheDocument();
		expect(screen.getByText("1993 · Debut · A2")).toBeInTheDocument();
		// The artists have a line of their own, above the details
		const artists = screen.getByText("Björk", {
			selector: ".MuiTypography-overline",
		});
		expect(
			artists.compareDocumentPosition(screen.getByText("1993 · Debut · A2")) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		// Nothing to say of a release with no year, and none of an artist
		expect(screen.queryByText(/unknown/)).not.toBeInTheDocument();
	});

	it("waits for typing to pause for half a second before searching", async () => {
		// Only these, so that the rest of the machinery is left to run for real
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		// Testing Library waits on a timer of its own, and advances it by calling
		// Jest, if it finds Jest's global
		vi.stubGlobal("jest", {
			advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms),
		});
		try {
			const fetch = vi
				.spyOn(globalThis, "fetch")
				.mockImplementation(async () => jsonResponse({ results: [] }));
			// No pause of its own between keystrokes: only the timers advanced here
			const user = userEvent.setup({
				advanceTimers: (ms) => vi.advanceTimersByTime(ms),
				delay: null,
			});
			renderApp("/nope");
			await user.type(screen.getByRole("combobox", { name: "Search" }), "bj");
			await act(() => vi.advanceTimersByTimeAsync(300));
			expect(fetch).not.toHaveBeenCalled();
			// Typing again starts the wait over
			await user.keyboard("ork");
			await act(() => vi.advanceTimersByTimeAsync(499));
			expect(fetch).not.toHaveBeenCalled();
			await act(() => vi.advanceTimersByTimeAsync(1));
			// One search for the whole word, none for its prefixes
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(String((fetch.mock.calls[0][0] as Request).url)).toContain(
				"name=bjork",
			);
		} finally {
			vi.useRealTimers();
			vi.unstubAllGlobals();
		}
	});

	describe("stale results", () => {
		const locality = {
			countries: [],
			edge_counts: {},
			edges: [],
			formats: [],
			genres: [],
			id: "a1",
			pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
			styles: [],
			vertices: [
				{ distance: 0, eid: 1, id: "a1", label: "artist", name: "Björk" },
			],
		};
		const artist = (id: number, name: string) => ({
			id,
			index: 0,
			label: "artist",
			name,
			url: "/",
		});

		/** A search API whose answer for each name is released by hand */
		const mockApi = () => {
			const searches: Record<string, (() => void) | undefined> = {};
			const asked: string[] = [];
			vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
				const url = new URL(String((input as Request).url));
				if (!url.pathname.includes("search")) {
					return jsonResponse(locality);
				}
				const name = url.searchParams.get("name") ?? "";
				asked.push(name);
				await new Promise<void>((resolve) => {
					searches[name] = resolve;
				});
				return jsonResponse({
					results: [
						name === "bjork"
							? artist(1, "Björk")
							: name === "bjorks"
								? artist(3, "Björks")
								: artist(2, "Prince"),
					],
				});
			});
			return {
				asked,
				release: async (name: string) => {
					await vi.waitFor(() => expect(searches[name]).toBeDefined());
					await act(async () => searches[name]?.());
				},
			};
		};

		const searchBox = () => screen.getByRole("combobox", { name: "Search" });

		it("shows none of the last search's results when searching again", async () => {
			const api = mockApi();
			renderApp("/nope");
			await userEvent.type(searchBox(), "bjork");
			await api.release("bjork");
			await userEvent.click(await screen.findByText("Björk"));
			await waitFor(() => expect(document.title).toContain("Björk"));

			// Back in the box, with the new search not yet answered
			await userEvent.click(searchBox());
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
			await userEvent.type(searchBox(), "prince");
			await waitFor(() => expect(api.asked).toContain("prince"));
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
			await api.release("prince");
			expect(await screen.findByText("Prince")).toBeInTheDocument();
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
		});

		it("keeps the last results while a search is refined, until the new ones arrive", async () => {
			const api = mockApi();
			renderApp("/nope");
			await userEvent.type(searchBox(), "bjork");
			await api.release("bjork");
			expect(await screen.findByText("Björk")).toBeInTheDocument();

			await userEvent.type(searchBox(), "s");
			await waitFor(() => expect(api.asked).toContain("bjorks"));
			// Asked for, and not answered
			expect(screen.getByText("Björk")).toBeInTheDocument();
			await api.release("bjorks");
			expect(await screen.findByText("Björks")).toBeInTheDocument();
			expect(screen.queryByText("Prince")).not.toBeInTheDocument();
			expect(screen.queryByText(/^Björk$/)).not.toBeInTheDocument();
		});

		it("drops them on leaving the box, though the same search is typed again at once", async () => {
			const api = mockApi();
			renderApp("/nope");
			await userEvent.type(searchBox(), "bjork");
			await api.release("bjork");
			expect(await screen.findByText("Björk")).toBeInTheDocument();
			await userEvent.tab();
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
			await userEvent.click(searchBox());
			expect(searchBox()).toHaveValue("");
			await userEvent.type(searchBox(), "prince");
			await waitFor(() => expect(api.asked).toContain("prince"));
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
		});

		it("drops them on escaping the box", async () => {
			const api = mockApi();
			renderApp("/nope");
			await userEvent.type(searchBox(), "bjork");
			await api.release("bjork");
			expect(await screen.findByText("Björk")).toBeInTheDocument();
			// The first escape closes the list, and the second empties the box
			await userEvent.keyboard("{Escape}{Escape}");
			expect(searchBox()).toHaveValue("");
			await userEvent.type(searchBox(), "prince");
			await waitFor(() => expect(api.asked).toContain("prince"));
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
		});

		it("shows none when the box is emptied, however soon the debounce runs out", async () => {
			const api = mockApi();
			renderApp("/nope");
			await userEvent.type(searchBox(), "bjork");
			await api.release("bjork");
			expect(await screen.findByText("Björk")).toBeInTheDocument();
			await userEvent.clear(searchBox());
			// At once, not once the debounce has caught up with the empty box
			expect(screen.queryByText("Björk")).not.toBeInTheDocument();
		});
	});
});
