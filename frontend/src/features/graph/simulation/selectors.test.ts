import { describe, expect, it } from "vitest";
import type { RootState } from "../../../app/store";
import { setupStore } from "../../../app/store";
import { initialState } from "../graphSlice";
import { selectSimulationEdges, selectSimulationVertices } from "./selectors";

const graph = {
	...initialState,
	edges: [
		{ direction: 1, name: "Member Of", that_id: "a2", this_id: "a1" },
		{ direction: 0, name: "Alias Of", that_id: "a3", this_id: "a1" },
	],
	id: "a1",
	vertices: [
		{
			child_count: 5,
			distance: 0,
			eid: 1,
			id: "a1",
			label: "artist",
			name: "A",
		},
		{ distance: 1, eid: 2, id: "a2", label: "artist", name: "B" },
	],
} satisfies RootState["graph"];

describe("simulation selectors", () => {
	it("adapts the vertices and edges in the store", () => {
		const state = setupStore({ graph }).getState();
		expect(selectSimulationVertices(state)).toEqual([
			{
				childCount: 5,
				distance: 0,
				id: "a1",
				hasMore: false,
				hasVideos: false,
				name: "A",
				shape: 2,
			},
			{
				childCount: 0,
				distance: 1,
				id: "a2",
				hasMore: false,
				hasVideos: false,
				name: "B",
				shape: 2,
			},
		]);
		expect(selectSimulationEdges(state)).toEqual([
			{
				alias: false,
				key: "a1|a2|1|Member Of",
				name: "Member Of",
				source: "a1",
				target: "a2",
			},
			{
				alias: true,
				key: "a1|a3|0|Alias Of",
				name: "Alias Of",
				source: "a1",
				target: "a3",
			},
		]);
	});

	it("gives the same arrays until the graph is replaced", () => {
		const state = setupStore({ graph }).getState();
		expect(selectSimulationVertices(state)).toBe(
			selectSimulationVertices(state),
		);
		// An unrelated change to the graph state keeps what depends on neither
		const other = { ...state, graph: { ...state.graph, genres: ["Rock"] } };
		expect(selectSimulationVertices(other)).toBe(
			selectSimulationVertices(state),
		);
		expect(selectSimulationEdges(other)).toBe(selectSimulationEdges(state));
	});
});
