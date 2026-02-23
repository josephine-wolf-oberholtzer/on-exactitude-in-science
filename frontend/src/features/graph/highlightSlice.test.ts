import { describe, expect, it } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { setupStore } from "../../app/store";
import { setLocality } from "./graphSlice";
import { selectHighlightPreview, setHighlightPreview } from "./highlightSlice";

const locality: LocalityResponse = {
	countries: [],
	edge_counts: {},
	edges: [],
	formats: [],
	genres: [],
	id: "r1",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
	styles: [],
	vertices: [
		{
			distance: 0,
			eid: 1,
			genres: ["Jazz"],
			id: "r1",
			label: "release",
			name: "R",
		},
	],
};

describe("highlight preview", () => {
	it("starts with nothing", () => {
		expect(selectHighlightPreview(setupStore().getState())).toBeNull();
	});

	it("holds the chip's value, and then another, or nothing", () => {
		const store = setupStore();
		store.dispatch(setHighlightPreview({ category: "genres", value: "Jazz" }));
		expect(selectHighlightPreview(store.getState())).toEqual({
			category: "genres",
			value: "Jazz",
		});
		store.dispatch(setHighlightPreview({ category: "roles", value: "Guitar" }));
		expect(selectHighlightPreview(store.getState())?.value).toBe("Guitar");
		store.dispatch(setHighlightPreview(null));
		expect(selectHighlightPreview(store.getState())).toBeNull();
	});

	it("is dropped with the graph", () => {
		const store = setupStore();
		store.dispatch(setHighlightPreview({ category: "genres", value: "Jazz" }));
		store.dispatch(setLocality(locality));
		expect(selectHighlightPreview(store.getState())).toBeNull();
	});
});
