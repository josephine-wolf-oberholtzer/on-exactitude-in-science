import { describe, expect, it } from "vitest";
import { setupStore } from "../../app/store";
import { closePlaylist, openPlaylist, selectPlaylist } from "./playlistSlice";

const first = {
	label: "release",
	name: "Windowlicker",
	path: "/release/3666",
	videos: [{ title: "A", url: "u1" }],
};
const second = {
	label: "release",
	name: "Debut",
	path: "/release/3",
	videos: [{ title: "B", url: "u2" }],
};

describe("playlistSlice", () => {
	it("starts closed, opens, is replaced by another, and closes", () => {
		const store = setupStore();
		expect(selectPlaylist(store.getState())).toBeNull();
		store.dispatch(openPlaylist(first));
		expect(selectPlaylist(store.getState())).toEqual(first);
		store.dispatch(openPlaylist(second));
		expect(selectPlaylist(store.getState())).toEqual(second);
		store.dispatch(closePlaylist());
		expect(selectPlaylist(store.getState())).toBeNull();
	});
});
