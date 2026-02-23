import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { setupStore } from "../../app/store";
import { openPlaylist, selectPlaylist } from "./playlistSlice";
import { VideoPlaylist } from "./VideoPlaylist";

const videos = [
	{ title: "First", url: "https://www.youtube.com/watch?v=aaa" },
	{ title: "Second", url: "https://youtu.be/bbb" },
	{ title: "Elsewhere", url: "https://example.com/video" },
];

const mount = (open = true) => {
	const store = setupStore();
	if (open) {
		store.dispatch(
			openPlaylist({
				artists: "Autechre",
				label: "release",
				name: "Windowlicker",
				path: "/release/3666",
				videos,
				year: 1999,
			}),
		);
	}
	render(
		<MemoryRouter initialEntries={["/master/1?genres=Rock"]}>
			<Provider store={store}>
				<VideoPlaylist />
			</Provider>
		</MemoryRouter>,
	);
	return store;
};

describe("VideoPlaylist", () => {
	it("shows nothing while there is no playlist", () => {
		mount(false);
		expect(screen.queryByRole("region")).not.toBeInTheDocument();
	});

	it("is named for the vertex, with the first video loaded and not playing, and the videos by name", () => {
		mount();
		const panel = screen.getByRole("region", { name: "Windowlicker" });
		expect(within(panel).getByTitle("First")).toHaveAttribute(
			"src",
			"https://www.youtube-nocookie.com/embed/aaa",
		);
		const list = within(panel).getByRole("list", { name: "Videos" });
		expect(
			within(list)
				.getAllByRole("button")
				.map((button) => button.textContent),
		).toEqual(["First", "Second", "Elsewhere"]);
		expect(within(list).getByRole("button", { name: "First" })).toHaveClass(
			"Mui-selected",
		);
	});

	it("has the kind, year and artists in a line under the name, outside its link", () => {
		mount();
		const link = screen.getByRole("link", { name: "Windowlicker" });
		const line = screen.getByText("release · 1999 · Autechre");
		expect(
			link.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(link).not.toContainElement(line);
		// The name is still what the panel is called
		expect(
			screen.getByRole("region", { name: "Windowlicker" }),
		).toBeInTheDocument();
	});

	it("leaves out the artists and year when it has none", async () => {
		const store = mount();
		store.dispatch(
			openPlaylist({
				label: "master",
				name: "Debut",
				path: "/master/3",
				videos,
			}),
		);
		expect(await screen.findByText("master")).toBeInTheDocument();
		expect(screen.queryByText("Autechre")).not.toBeInTheDocument();
		expect(screen.queryByText("1999")).not.toBeInTheDocument();
	});

	it("links its title to the vertex's locality, carrying the filters", () => {
		mount();
		expect(screen.getByRole("link", { name: "Windowlicker" })).toHaveAttribute(
			"href",
			"/release/3666?genres=Rock",
		);
	});

	it("plays the video whose name is clicked", async () => {
		mount();
		await userEvent.click(screen.getByRole("button", { name: "Second" }));
		expect(screen.getByTitle("Second")).toHaveAttribute(
			"src",
			"https://www.youtube-nocookie.com/embed/bbb?autoplay=1",
		);
		expect(screen.getByRole("button", { name: "Second" })).toHaveClass(
			"Mui-selected",
		);
	});

	it("links out for a video that is not on YouTube, rather than embed it", async () => {
		mount();
		await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
		expect(screen.queryByTitle("Elsewhere")).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Open it" })).toHaveAttribute(
			"href",
			"https://example.com/video",
		);
	});

	it("is replaced by another vertex's videos, from the first", async () => {
		const store = mount();
		await userEvent.click(screen.getByRole("button", { name: "Second" }));
		store.dispatch(
			openPlaylist({
				label: "master",
				name: "Debut",
				path: "/release/3",
				videos: [{ title: "Other", url: "https://youtu.be/ccc" }],
			}),
		);
		expect(
			await screen.findByRole("region", { name: "Debut" }),
		).toBeInTheDocument();
		expect(screen.getByTitle("Other")).toHaveAttribute(
			"src",
			"https://www.youtube-nocookie.com/embed/ccc",
		);
	});

	it("closes from its button", async () => {
		const store = mount();
		await userEvent.click(screen.getByRole("button", { name: "Close" }));
		expect(selectPlaylist(store.getState())).toBeNull();
		expect(screen.queryByRole("region")).not.toBeInTheDocument();
	});
});
