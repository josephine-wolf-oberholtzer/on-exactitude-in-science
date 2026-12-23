import { createSelector } from "@reduxjs/toolkit";
import {
	selectGraphEdges,
	selectGraphVertices,
	vertexValues,
} from "./graphSlice";
import { selectHighlightPreview } from "./highlightSlice";
import { edgeKey } from "./simulation/input";

/** What of the loaded graph is lit up: vertices by ID, and edges by key. */
export interface HighlightedEntities {
	edgeKeys: string[];
	vertexIds: string[];
}

const NOTHING: HighlightedEntities = { edgeKeys: [], vertexIds: [] };

/**
 * The vertices and edges that have the value of the chip under the pointer. A
 * vertex has the values of its country, formats, genres, label and styles. An
 * edge has its name, which is its role.
 */
export const selectHighlightedEntities = createSelector(
	[selectHighlightPreview, selectGraphVertices, selectGraphEdges],
	(preview, vertices, edges): HighlightedEntities => {
		if (!preview) {
			return NOTHING;
		}
		const { category, value } = preview;
		return category === "roles"
			? {
					edgeKeys: edges.filter(({ name }) => name === value).map(edgeKey),
					vertexIds: [],
				}
			: {
					edgeKeys: [],
					vertexIds: vertices
						.filter((vertex) => vertexValues(vertex, category).includes(value))
						.map(({ id }) => id),
				};
	},
);
