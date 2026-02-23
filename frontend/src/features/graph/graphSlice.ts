import {
	createSelector,
	createSlice,
	type PayloadAction,
} from "@reduxjs/toolkit";
import type { LocalityResponse } from "../../api/api";
import type { RootState } from "../../app/store";
import { FILTER_CATEGORIES, type FilterCategory } from "./filters";
import type { GraphSelection } from "./selection";

// The same keys as LocalityResponse, and the selection. The id is null until a
// response has been loaded.
export type GraphState = Omit<LocalityResponse, "id"> & {
	id: string | null;
	selection: GraphSelection | null;
};

export const initialState: GraphState = {
	countries: [],
	edge_counts: {},
	edges: [],
	formats: [],
	genres: [],
	id: null,
	pagination: { page: 1, page_count: 1, page_size: 0, total: 0 },
	selection: null,
	styles: [],
	vertices: [],
};

export const graphSlice = createSlice({
	initialState,
	name: "graph",
	reducers: {
		clearLocality: () => initialState,
		// Selecting nothing, which a click on the background does
		select: (state, action: PayloadAction<GraphSelection | null>) => {
			state.selection = action.payload;
		},
		// A new graph has none of what was selected in the last, but has its center
		// selected, free to move until it is clicked
		setLocality: (_state, action: PayloadAction<LocalityResponse>) => ({
			...action.payload,
			selection: action.payload.vertices.some(
				(vertex) => vertex.id === action.payload.id,
			)
				? { id: action.payload.id, kind: "vertex", pinned: false }
				: null,
		}),
	},
});

export const { clearLocality, select, setLocality } = graphSlice.actions;

export const selectGraphCountries = (state: RootState) => state.graph.countries;
export const selectGraphEdgeCounts = (state: RootState) =>
	state.graph.edge_counts;
export const selectGraphEdges = (state: RootState) => state.graph.edges;
export const selectGraphFormats = (state: RootState) => state.graph.formats;
export const selectGraphGenres = (state: RootState) => state.graph.genres;
export const selectGraphId = (state: RootState) => state.graph.id;
export const selectGraphPagination = (state: RootState) =>
	state.graph.pagination;
export const selectGraphSelection = (state: RootState) => state.graph.selection;
export const selectGraphStyles = (state: RootState) => state.graph.styles;
export const selectGraphVertices = (state: RootState) => state.graph.vertices;
export const selectGraphCenter = createSelector(
	[selectGraphId, selectGraphVertices],
	(id, vertices) => vertices.find((vertex) => vertex.id === id),
);

export const vertexValues = (
	vertex: GraphState["vertices"][number],
	category: FilterCategory,
): readonly string[] => {
	switch (category) {
		case "countries":
			return vertex.country ? [vertex.country] : [];
		case "labels":
			return [vertex.label];
		case "roles":
			// Roles are edges, not vertex attributes
			return [];
		default:
			return vertex[category] ?? [];
	}
};

/**
 * How many of the loaded vertices have each filterable value. Only the
 * current page of the graph is counted. Roles are counted among the loaded
 * edges instead.
 */
export const selectGraphValueCounts = createSelector(
	[selectGraphVertices, selectGraphEdges],
	(vertices, edges) => {
		const counts = {} as Record<FilterCategory, Record<string, number>>;
		for (const category of FILTER_CATEGORIES) counts[category] = {};
		for (const vertex of vertices) {
			for (const category of FILTER_CATEGORIES) {
				for (const value of vertexValues(vertex, category)) {
					counts[category][value] = (counts[category][value] ?? 0) + 1;
				}
			}
		}
		for (const edge of edges) {
			counts.roles[edge.name] = (counts.roles[edge.name] ?? 0) + 1;
		}
		return counts;
	},
);

/**
 * The filterable values of the center vertex. Its roles are the names of all
 * of its edges, whether or not they are in the loaded graph.
 */
export const selectCenterValues = createSelector(
	[selectGraphCenter, selectGraphEdgeCounts],
	(center, edgeCounts) => {
		const values = {} as Record<FilterCategory, readonly string[]>;
		for (const category of FILTER_CATEGORIES) {
			values[category] = center ? vertexValues(center, category) : [];
		}
		values.roles = Object.keys(edgeCounts).sort();
		return values;
	},
);

/**
 * The earliest and latest years among the loaded vertices, if any have one.
 */
export const selectGraphYearBounds = createSelector(
	[selectGraphVertices],
	(vertices): [number, number] | undefined => {
		const years = vertices.flatMap((vertex) => vertex.year ?? []);
		return years.length ? [Math.min(...years), Math.max(...years)] : undefined;
	},
);
