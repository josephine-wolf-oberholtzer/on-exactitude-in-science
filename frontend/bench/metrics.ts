import type { SimGraph, SimNode } from "./graph.ts";

export interface Quality {
	/** Variation of the straight-line lengths of the edges, over their mean */
	edgeLengthCV: number;
	/** Pairs of vertices that are closer than their radii together */
	overlaps: number;
	/**
	 * How far the layout's distances stray from the graph's, after scaling it to
	 * fit as well as it can: 0 is perfect
	 */
	stress: number;
}

const SOURCES = 100;

const adjacency = (graph: SimGraph): number[][] => {
	const neighbors: number[][] = graph.vertexIds.map(() => []);
	for (const [a, b] of graph.edges) {
		neighbors[a].push(b);
		neighbors[b].push(a);
	}
	return neighbors;
};

/** Hops from one vertex to the rest: -1 where there is no path */
const hops = (neighbors: number[][], source: number): Int32Array => {
	const distance = new Int32Array(neighbors.length).fill(-1);
	distance[source] = 0;
	const queue = [source];
	for (let head = 0; head < queue.length; head++) {
		const current = queue[head];
		for (const next of neighbors[current]) {
			if (distance[next] === -1) {
				distance[next] = distance[current] + 1;
				queue.push(next);
			}
		}
	}
	return distance;
};

/**
 * Judge the layout of the vertices (not the rudders or control points), which
 * the many-body approximations and the sampling could each distort.
 */
export const measure = (graph: SimGraph): Quality => {
	const positions = graph.nodes.filter((node) => node.kind === "vertex");
	const count = positions.length;
	const neighbors = adjacency(graph);
	// Stress against hop counts from an evenly spread set of sources
	const step = Math.max(1, Math.floor(count / SOURCES));
	let sumWED = 0;
	let sumWEE = 0;
	let sumWDD = 0;
	const pairs: [number, number][] = [];
	for (let source = 0; source < count; source += step) {
		const distance = hops(neighbors, source);
		for (let other = 0; other < count; other++) {
			if (other !== source && distance[other] > 0) {
				const euclid = Math.hypot(
					(positions[source].x ?? 0) - (positions[other].x ?? 0),
					(positions[source].y ?? 0) - (positions[other].y ?? 0),
				);
				const weight = 1 / (distance[other] * distance[other]);
				sumWED += weight * euclid * distance[other];
				sumWEE += weight * euclid * euclid;
				sumWDD += weight * distance[other] * distance[other];
				pairs.push([euclid, distance[other]]);
			}
		}
	}
	const scale = sumWEE > 0 ? sumWED / sumWEE : 0;
	let residual = 0;
	for (const [euclid, graphDistance] of pairs) {
		const weight = 1 / (graphDistance * graphDistance);
		residual += weight * (scale * euclid - graphDistance) ** 2;
	}
	// Edge lengths
	const lengths = graph.edges.map(([a, b]) =>
		Math.hypot(
			(positions[a].x ?? 0) - (positions[b].x ?? 0),
			(positions[a].y ?? 0) - (positions[b].y ?? 0),
		),
	);
	const mean =
		lengths.reduce((sum, length) => sum + length, 0) / (lengths.length || 1);
	const variance =
		lengths.reduce((sum, length) => sum + (length - mean) ** 2, 0) /
		(lengths.length || 1);
	// Overlaps: every pair is fine at these sizes
	let overlaps = 0;
	for (let i = 0; i < count; i++) {
		for (let j = i + 1; j < count; j++) {
			const gap = Math.hypot(
				(positions[i].x ?? 0) - (positions[j].x ?? 0),
				(positions[i].y ?? 0) - (positions[j].y ?? 0),
			);
			if (gap < graph.vertexRadii[i] + graph.vertexRadii[j]) {
				overlaps += 1;
			}
		}
	}
	return {
		edgeLengthCV: mean > 0 ? Math.sqrt(variance) / mean : 0,
		overlaps,
		stress: sumWDD > 0 ? residual / sumWDD : 0,
	};
};

export const hasFiniteLayout = (nodes: SimNode[]): boolean =>
	nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y));
