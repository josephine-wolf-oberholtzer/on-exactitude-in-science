import { createSelector } from "@reduxjs/toolkit";
import { selectGraphEdges, selectGraphVertices } from "../graphSlice";
import { toSimulationEdge, toSimulationVertex } from "./input";

/**
 * The loaded graph as the simulation takes it. Each is rebuilt only when its part
 * of the graph is replaced, so that they can be an effect's dependencies.
 */
export const selectSimulationVertices = createSelector(
	[selectGraphVertices],
	(vertices) => vertices.map(toSimulationVertex),
);

export const selectSimulationEdges = createSelector(
	[selectGraphEdges],
	(edges) => edges.map(toSimulationEdge),
);
