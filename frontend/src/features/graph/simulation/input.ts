import type { LocalityResponse } from "../../../api/api";
import type { SimulationEdge, SimulationVertex } from "./GraphSimulation";
import { shapeOfLabel } from "./shapes";

type Vertex = LocalityResponse["vertices"][number];
type Edge = LocalityResponse["edges"][number];

/** The name of the edge between a vertex and its aliases */
export const ALIAS_OF = "Alias Of";

/**
 * An edge's identity. The API gives none, and several edges can join the same
 * two vertices, under different names.
 */
export const edgeKey = (edge: Edge): string =>
	`${edge.this_id}|${edge.that_id}|${edge.direction}|${edge.name}`;

/** What the graph calls a vertex: a track by its position too, as "A2 · Name" */
export const vertexDisplayName = (vertex: Vertex): string =>
	vertex.label === "track" && vertex.position
		? `${vertex.position} · ${vertex.name}`
		: vertex.name;

export const toSimulationVertex = (vertex: Vertex): SimulationVertex => ({
	childCount: vertex.child_count ?? 0,
	distance: vertex.distance,
	hasMore: vertex.has_more ?? false,
	hasVideos: (vertex.videos?.length ?? 0) > 0,
	id: vertex.id,
	name: vertexDisplayName(vertex),
	shape: shapeOfLabel(vertex.label),
});

export const toSimulationEdge = (edge: Edge): SimulationEdge => ({
	alias: edge.name === ALIAS_OF,
	key: edgeKey(edge),
	name: edge.name,
	source: edge.this_id,
	target: edge.that_id,
});
