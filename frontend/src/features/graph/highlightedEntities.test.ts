import { describe, expect, it } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { setupStore } from "../../app/store";
import { setLocality } from "./graphSlice";
import { selectHighlightedEntities } from "./highlightedEntities";
import { setHighlightPreview } from "./highlightSlice";

const locality: LocalityResponse = {
	countries: [],
	edge_counts: {},
	edges: [
		{ direction: -1, name: "Producer", that_id: "r2", this_id: "a1" },
		{ direction: -1, name: "Guitar", that_id: "r3", this_id: "a1" },
		{ direction: -1, name: "Producer", that_id: "r3", this_id: "a2" },
	],
	formats: [],
	genres: [],
	id: "a1",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
	styles: [],
	vertices: [
		{
			country: "IS",
			distance: 0,
			eid: 1,
			id: "a1",
			label: "artist",
			name: "A",
		},
		{ distance: 1, eid: 2, id: "a2", label: "artist", name: "B" },
		{
			country: "GB",
			distance: 1,
			eid: 2,
			genres: ["Jazz"],
			id: "r2",
			label: "release",
			name: "R2",
			styles: ["Bop"],
		},
		{
			country: "GB",
			distance: 1,
			eid: 3,
			genres: ["Jazz", "Rock"],
			id: "r3",
			label: "release",
			name: "R3",
		},
	],
};

const setup = (preview?: [string, string]) => {
	const store = setupStore();
	store.dispatch(setLocality(locality));
	if (preview) {
		store.dispatch(
			setHighlightPreview({
				category: preview[0] as "genres",
				value: preview[1],
			}),
		);
	}
	return selectHighlightedEntities(store.getState());
};

describe("selectHighlightedEntities", () => {
	it("is nothing when no chip is under the pointer", () => {
		expect(setup()).toEqual({ edgeKeys: [], vertexIds: [] });
	});

	it("is the vertices that have the genre, country, label or style", () => {
		expect(setup(["genres", "Rock"]).vertexIds).toEqual(["r3"]);
		expect(setup(["countries", "GB"]).vertexIds).toEqual(["r2", "r3"]);
		expect(setup(["labels", "artist"]).vertexIds).toEqual(["a1", "a2"]);
		expect(setup(["styles", "Bop"]).vertexIds).toEqual(["r2"]);
	});

	it("is the edges that have the role, and no vertices", () => {
		expect(setup(["roles", "Producer"])).toEqual({
			edgeKeys: ["a1|r2|-1|Producer", "a2|r3|-1|Producer"],
			vertexIds: [],
		});
	});

	it("is nothing for a value that nothing in the graph has", () => {
		expect(setup(["genres", "Polka"])).toEqual({ edgeKeys: [], vertexIds: [] });
		expect(setup(["roles", "Mixed By"])).toEqual({
			edgeKeys: [],
			vertexIds: [],
		});
	});

	it("is the same object while nothing is under the pointer", () => {
		const store = setupStore();
		store.dispatch(setLocality(locality));
		expect(selectHighlightedEntities(store.getState())).toBe(
			selectHighlightedEntities(store.getState()),
		);
	});
});
