import { describe, expect, it } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { setupStore } from "../../app/store";
import { select, selectGraphSelection, setLocality } from "./graphSlice";

const locality: LocalityResponse = {
	countries: [],
	edge_counts: {},
	edges: [],
	formats: [],
	genres: [],
	id: "a1",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
	styles: [],
	vertices: [{ distance: 0, eid: 1, id: "a1", label: "artist", name: "A" }],
};

describe("selection", () => {
	it("starts with nothing selected", () => {
		expect(selectGraphSelection(setupStore().getState())).toBeNull();
	});

	it("holds a vertex or an edge, and then another, or nothing", () => {
		const store = setupStore();
		store.dispatch(select({ id: "a1", kind: "vertex" }));
		expect(selectGraphSelection(store.getState())).toEqual({
			id: "a1",
			kind: "vertex",
		});
		store.dispatch(select({ key: "a1|a2|1|Member Of", kind: "edge" }));
		expect(selectGraphSelection(store.getState())).toEqual({
			key: "a1|a2|1|Member Of",
			kind: "edge",
		});
		store.dispatch(select(null));
		expect(selectGraphSelection(store.getState())).toBeNull();
	});

	it("is replaced by the center, not pinned, by a new graph", () => {
		const store = setupStore();
		store.dispatch(select({ id: "a2", kind: "vertex" }));
		store.dispatch(setLocality(locality));
		expect(selectGraphSelection(store.getState())).toEqual({
			id: "a1",
			kind: "vertex",
			pinned: false,
		});
		expect(store.getState().graph.id).toBe("a1");
	});
});
