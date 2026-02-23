import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface LocalityVertex {
	child_count?: number | null;
	distance: number;
	id: string;
	label: string;
	name: string;
}

export interface LocalityEdge {
	direction: number;
	name: string;
	that_id: string;
	this_id: string;
}

export interface Locality {
	edges: LocalityEdge[];
	id: string;
	vertices: LocalityVertex[];
}

export type NodeKind = "control" | "rudder" | "vertex";

/** What d3-force reads and writes on a node. */
export interface SimNode {
	id: string;
	kind: NodeKind;
	/** Undefined for control nodes, which the links count as 1 */
	radius?: number;
	vx?: number;
	vy?: number;
	x?: number;
	y?: number;
}

export interface SimLink {
	id: string;
	source: string;
	target: string;
}

/** A graph ready for a simulation, and what the metrics need to judge its layout. */
export interface SimGraph {
	controlCount: number;
	/** Pairs of indexes into ``vertexIds`` */
	edges: [number, number][];
	links: SimLink[];
	nodes: SimNode[];
	vertexIds: string[];
	vertexRadii: number[];
}

const ALIAS_OF = "Alias Of";

export const edgeKey = (edge: LocalityEdge): string =>
	`${edge.this_id}|${edge.that_id}|${edge.direction}|${edge.name}`;

/**
 * Build the simulation's nodes and links from a locality response, as the
 * archive did, in 2D:
 *
 * - a node for each vertex, with a radius of sqrt(child count + 1);
 * - a rudder node for each vertex, linked to it, which drifts to the side of
 *   the vertex away from its neighbors and so tells which way to face its label;
 * - a control node for each edge, linked to both ends, which becomes the control
 *   point of the edge's Bézier curve;
 * - except that an "Alias Of" edge is a plain link between its vertices.
 *
 * Every call makes new objects, because simulations write to them.
 */
export const buildGraph = (locality: Locality): SimGraph => {
	const nodes: SimNode[] = [];
	const links: SimLink[] = [];
	const indexById = new Map<string, number>();
	const vertexRadii: number[] = [];
	for (const vertex of locality.vertices) {
		const radius = Math.sqrt((vertex.child_count ?? 0) + 1);
		const rudderId = `${vertex.id}-rudder`;
		indexById.set(vertex.id, indexById.size);
		vertexRadii.push(radius);
		nodes.push({ id: vertex.id, kind: "vertex", radius });
		nodes.push({ id: rudderId, kind: "rudder", radius });
		links.push({ id: rudderId, source: vertex.id, target: rudderId });
	}
	const edges: [number, number][] = [];
	let controlCount = 0;
	for (const edge of locality.edges) {
		const source = indexById.get(edge.this_id);
		const target = indexById.get(edge.that_id);
		if (source === undefined || target === undefined) {
			continue;
		}
		edges.push([source, target]);
		const key = edgeKey(edge);
		if (edge.name === ALIAS_OF) {
			links.push({ id: key, source: edge.this_id, target: edge.that_id });
			continue;
		}
		controlCount += 1;
		nodes.push({ id: key, kind: "control" });
		links.push({
			id: `${edge.this_id}-to-${key}`,
			source: edge.this_id,
			target: key,
		});
		links.push({
			id: `${key}-to-${edge.that_id}`,
			source: key,
			target: edge.that_id,
		});
	}
	return {
		controlCount,
		edges,
		links,
		nodes,
		vertexIds: locality.vertices.map((vertex) => vertex.id),
		vertexRadii,
	};
};

/**
 * A larger graph made of disjoint copies of localities, with each copy's IDs
 * prefixed. For scaling tests only: real responses top out at 500 vertices.
 */
export const merge = (localities: Locality[]): Locality => ({
	edges: localities.flatMap((locality, copy) =>
		locality.edges.map((edge) => ({
			...edge,
			that_id: `${copy}:${edge.that_id}`,
			this_id: `${copy}:${edge.this_id}`,
		})),
	),
	id: localities.map((locality) => locality.id).join("+"),
	vertices: localities.flatMap((locality, copy) =>
		locality.vertices.map((vertex) => ({
			...vertex,
			id: `${copy}:${vertex.id}`,
		})),
	),
});

const FIXTURES = join(import.meta.dirname, "fixtures");

/** The captured responses, largest (by edges) first, keyed by file name. */
export const loadFixtures = (): [string, Locality][] =>
	readdirSync(FIXTURES)
		.filter((name) => name.endsWith(".json"))
		.map((name): [string, Locality] => [
			name.replace(/\.json$/, ""),
			JSON.parse(readFileSync(join(FIXTURES, name), "utf8")) as Locality,
		])
		.sort(([, a], [, b]) => b.edges.length - a.edges.length);
