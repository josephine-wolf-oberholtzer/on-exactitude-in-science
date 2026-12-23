import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { setupStore } from "../../app/store";
import { EntityCaption } from "./EntityCaption";
import { select, setLocality } from "./graphSlice";
import { selectPlaylist } from "./playlistSlice";
import type { GraphSelection } from "./selection";

type Edge = LocalityResponse["edges"][number];

const edges: Edge[] = [
	{ direction: -1, name: "Member Of", that_id: "a2", this_id: "a1" },
	{ direction: -1, name: "Producer", that_id: "r3", this_id: "a1" },
	{ direction: 1, name: "Subrelease Of", that_id: "a1", this_id: "r3" },
	{ direction: 0, name: "Alias Of", that_id: "a2", this_id: "a1" },
	// Stored from the artist, to the release it wrote, as credits are
	{ direction: -1, name: "Written By", that_id: "r3", this_id: "a1" },
];

const mount = (selection: GraphSelection | null) => {
	const store = setupStore();
	store.dispatch(
		setLocality({
			countries: [],
			edge_counts: {},
			edges,
			formats: [],
			genres: [],
			id: "a1",
			pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
			styles: [],
			vertices: [
				{ distance: 0, eid: 1, id: "a1", label: "artist", name: "Björk" },
				{
					distance: 1,
					eid: 2,
					id: "a2",
					label: "company",
					name: "One Little Independent",
				},
				{
					distance: 1,
					eid: 3,
					id: "r3",
					label: "release",
					name: "Debut",
					videos: [{ title: "Human Behaviour", url: "https://youtu.be/x" }],
					year: 1993,
				},
				{
					distance: 1,
					eid: 3,
					id: "t3-4",
					index: 4,
					label: "track",
					name: "Venus as a Boy",
					artists: "Björk",
					position: "A2",
					title: "Debut",
					year: 1993,
				},
			],
		}),
	);
	store.dispatch(select(selection));
	return {
		store,
		...render(
			<Provider store={store}>
				<EntityCaption />
			</Provider>,
		),
	};
};

const edge = (index: number): GraphSelection => ({
	key: `${edges[index].this_id}|${edges[index].that_id}|${edges[index].direction}|${edges[index].name}`,
	kind: "edge",
});

describe("EntityCaption", () => {
	it("shows nothing when nothing is selected", () => {
		mount(null);
		expect(screen.queryByRole("region")).not.toBeInTheDocument();
	});

	it("shows a YouTube icon after the name of a selected vertex that has videos, outside the link", () => {
		mount({ id: "r3", kind: "vertex" });
		const caption = screen.getByRole("region", { name: "Selection" });
		const icon = within(caption).getByTestId("YouTubeIcon");
		expect(icon).toBeInTheDocument();
		const link = within(caption).getByRole("link", { name: "Debut" });
		expect(link).not.toContainElement(icon);
		// After the name, not before it
		expect(
			link.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("opens the playlist of the videos when the YouTube icon is clicked", async () => {
		const { store } = mount({ id: "r3", kind: "vertex" });
		expect(selectPlaylist(store.getState())).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: "Videos" }));
		expect(selectPlaylist(store.getState())).toEqual({
			artists: undefined,
			label: "release",
			name: "Debut",
			path: "/release/3",
			videos: [{ title: "Human Behaviour", url: "https://youtu.be/x" }],
			year: 1993,
		});
	});

	it("shows no YouTube icon for a vertex without videos", () => {
		mount({ id: "a1", kind: "vertex" });
		expect(screen.queryByTestId("YouTubeIcon")).not.toBeInTheDocument();
	});

	it("shows no YouTube icon in the caption of an edge, whose ends have videos or not", () => {
		mount(edge(1));
		expect(screen.queryByTestId("YouTubeIcon")).not.toBeInTheDocument();
	});

	it("names a selected vertex, with its kind and year, linked to Discogs", () => {
		mount({ id: "r3", kind: "vertex" });
		const caption = screen.getByRole("region", { name: "Selection" });
		expect(within(caption).getByText("release")).toBeInTheDocument();
		expect(within(caption).getByText("1993")).toBeInTheDocument();
		const link = within(caption).getByRole("link", { name: "Debut" });
		expect(link).toHaveAttribute("href", "https://www.discogs.com/release/3");
		expect(link).toHaveAttribute("target", "_blank");
		expect(link.getAttribute("rel")).toContain("noopener");
	});

	it("puts the artists of a track on a line below the kind, above the details", () => {
		mount({ id: "t3-4", kind: "vertex" });
		const caption = screen.getByRole("region", { name: "Selection" });
		const artists = within(caption).getByText("Björk");
		expect(
			within(caption).getByText("track").compareDocumentPosition(artists) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			artists.compareDocumentPosition(
				within(caption).getByText("1993 · Debut · A2"),
			) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("puts the year, the title of a track's release and its position on a line below the kind", () => {
		mount({ id: "t3-4", kind: "vertex" });
		const caption = screen.getByRole("region", { name: "Selection" });
		const kind = within(caption).getByText("track");
		const details = within(caption).getByText("1993 · Debut · A2");
		const link = within(caption).getByRole("link", { name: "Venus as a Boy" });
		// The kind, then them, then the name
		expect(
			kind.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			details.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("leaves the year out when there is none, and links a company as a label", () => {
		mount({ id: "a2", kind: "vertex" });
		const caption = screen.getByRole("region");
		expect(within(caption).getByText("company")).toBeInTheDocument();
		expect(
			within(caption).getByRole("link", { name: "One Little Independent" }),
		).toHaveAttribute("href", "https://www.discogs.com/label/2");
	});

	it("says what a Member Of, Subsidiary Of or Subrelease Of edge is: is a", () => {
		mount(edge(0));
		const caption = screen.getByRole("region");
		expect(within(caption).getByText("is a")).toBeInTheDocument();
		expect(within(caption).getByText("Member Of")).toBeInTheDocument();
		const names = within(caption)
			.getAllByRole("link")
			.map((link) => link.textContent);
		expect(names).toEqual(["Björk", "One Little Independent"]);
	});

	it("puts the vertices in reading order, from the edge's direction", () => {
		// Stored from the release, with direction 1: it is a Subrelease Of the artist's
		mount(edge(2));
		const names = within(screen.getByRole("region"))
			.getAllByRole("link")
			.map((link) => link.textContent);
		expect(names).toEqual(["Björk", "Debut"]);
		expect(screen.getByText("is a")).toBeInTheDocument();
	});

	it("puts the vertices of a passive role the other way round", () => {
		mount(edge(4));
		const names = within(screen.getByRole("region"))
			.getAllByRole("link")
			.map((link) => link.textContent);
		expect(names).toEqual(["Debut", "Björk"]);
	});

	it('gives a role as it is, without "is a"', () => {
		mount(edge(1));
		const caption = screen.getByRole("region");
		expect(within(caption).getByText("Producer")).toBeInTheDocument();
		expect(within(caption).queryByText("is a")).not.toBeInTheDocument();
	});

	it("shows an alias with a swap icon at each end of its name, and the rest with arrows", () => {
		const { unmount } = mount(edge(3));
		expect(screen.getAllByTestId("SwapHorizRoundedIcon")).toHaveLength(2);
		expect(screen.queryByTestId("ArrowForwardIosRoundedIcon")).toBeNull();
		unmount();
		mount(edge(0));
		expect(screen.getAllByTestId("ArrowForwardIosRoundedIcon")).toHaveLength(2);
		expect(screen.queryByTestId("SwapHorizRoundedIcon")).toBeNull();
	});
});
