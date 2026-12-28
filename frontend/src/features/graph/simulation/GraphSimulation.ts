import type { SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import {
	forceCenter,
	forceLink,
	forceManyBody,
	forceSimulation,
	forceX,
	forceY,
	type Simulation,
} from "d3-force-wasm";
import { SETTINGS } from "./settings";

/** A vertex, as the simulation needs to know it. */
export interface SimulationVertex {
	childCount: number;
	/** How many edges from the center of the graph. Not used by the simulation, but kept for drawing. */
	distance: number;
	id: string;
	/** What a label says */
	name: string;
	/** What to draw it as, from ``shapes``. A circle if left out. */
	shape?: number;
	/** Whether it has edges that the graph does not show. Not used by the simulation, but kept for drawing. */
	hasMore?: boolean;
	/** Whether it has videos. Not used by the simulation, but kept for drawing. */
	hasVideos?: boolean;
}

/**
 * An edge between two vertices. Its key tells it apart from the others, which can
 * join the same pair of vertices under other names.
 */
export interface SimulationEdge {
	/**
	 * An alias is simulated like any other edge, with a control point of its own,
	 * but is drawn as a straight line between its vertices
	 */
	alias: boolean;
	key: string;
	/** What the edge says, such as "Member Of". Not used by the simulation, but kept for drawing. */
	name?: string;
	source: string;
	target: string;
}

/** An edge, as the layout lays it out: indexes into its buffers. */
export interface LayoutEdge {
	/** Whether the edge is drawn straight, whatever its control point is */
	alias: boolean;
	/** Of the control point in ``controls`` */
	control: number;
	key: string;
	/** What the edge says, such as "Member Of" */
	name?: string;
	/** Of the vertex at either end, in ``vertices`` */
	source: number;
	target: number;
}

/**
 * Where everything is, for whatever draws it. A layout is made new whenever the
 * graph changes, and its buffers are overwritten in place by every tick.
 *
 * Each position buffer holds an x and a y for each thing, in order.
 */
export interface Layout {
	/** The child count of each vertex */
	readonly childCounts: Uint32Array;
	/** One for each edge, in the order of ``edges``: the control point of its Bézier curve */
	readonly controls: Float32Array;
	/** The distance of each vertex from the center of the graph */
	readonly distances: Float32Array;
	readonly edges: readonly LayoutEdge[];
	/** The name of each vertex */
	readonly names: readonly string[];
	/** The radius of each vertex */
	readonly radii: Float32Array;
	/**
	 * One for each vertex, in the same order: the side of the vertex that its
	 * label faces is the one where the rudder is
	 */
	readonly rudders: Float32Array;
	/** The shape of each vertex, one of ``shapes``' */
	readonly shapes: Uint8Array;
	/** 1 for each vertex that has edges the graph does not show, and 0 for the rest */
	readonly hasMore: Uint8Array;
	/** 1 for each vertex that has videos, and 0 for the rest */
	readonly hasVideos: Uint8Array;
	readonly vertexIds: readonly string[];
	readonly vertexIndex: ReadonlyMap<string, number>;
	readonly vertices: Float32Array;
}

/** What a new graph added to the old one, and what it took away. */
export interface GraphChange {
	edges: { entered: string[]; exited: string[] };
	vertices: { entered: string[]; exited: string[] };
}

export interface GraphSimulationOptions {
	/**
	 * Most workers for a tick to use. Zero keeps it on one thread, which is all
	 * that a page without cross-origin isolation can have anyway. Null is as many
	 * as there are cores, less one.
	 */
	threads?: number | null;
}

type Kind = "control" | "rudder" | "vertex";

interface Node extends SimulationNodeDatum {
	id: string;
	kind: Kind;
	/** Not for control points, which count as 1 */
	radius?: number;
}

interface Link extends SimulationLinkDatum<Node> {
	source: string | Node;
	target: string | Node;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MINIMUM_NEW_DISTANCE = 1;

const radiusOf = (childCount: number) => Math.sqrt(childCount + 1);

/** A small deterministic generator of numbers in [0, 1), so that layouts repeat. */
const mulberry32 = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * A force-directed layout of a graph in 2D, with no idea of how it is drawn.
 *
 * Besides a node for each vertex there is
 *
 * - a rudder for each vertex, linked to it, which drifts to the side of the vertex
 *   that is away from its neighbors, and so says which way to face its label;
 * - a control point for each edge, linked to both ends, which pushes the edges
 *   apart and is the control point of the curve that is drawn for it. That goes
 *   for an alias too, whose control point keeps it clear of the others, though
 *   it is drawn straight and so does not bend toward it.
 *
 * Give it a graph with ``setGraph``, which keeps the positions of whatever was in
 * the one before, and call ``tick`` each frame until it says that nothing more is
 * moving.
 */
export class GraphSimulation {
	#controlNodes: Node[] = [];
	#layout: Layout = emptyLayout();
	#nodes = new Map<string, Node>();
	#random = mulberry32(1);
	#rudderNodes: Node[] = [];
	#simulation: Simulation<Node, Link>;
	#tickCount = 0;
	#vertexNodes: Node[] = [];

	constructor(options: GraphSimulationOptions = {}) {
		const link = forceLink<Node, Link>()
			.id((node) => node.id)
			.distance((link) => {
				const { source, target } = link as { source: Node; target: Node };
				return (source.radius || 1) + (target.radius || 1);
			})
			.iterations(SETTINGS.linkIterations);
		const gravity = (node: Node) =>
			node.kind === "rudder" ? 0 : SETTINGS.gravity;
		this.#simulation = forceSimulation<Node>()
			.stop()
			// Exact mode gives the same layout as d3-force would, a few times faster
			.precision("exact")
			.threads(options.threads ?? 0)
			.alpha(1)
			.alphaDecay(SETTINGS.alphaDecay)
			.velocityDecay(SETTINGS.velocityDecay)
			.force(
				"charge",
				forceManyBody<Node>()
					.distanceMax(SETTINGS.distanceMax)
					.distanceMin(SETTINGS.distanceMin)
					.strength((node) => SETTINGS.strength[node.kind]),
			)
			.force("links", link)
			.force("x", forceX<Node>().strength(gravity))
			.force("y", forceY<Node>().strength(gravity))
			.force("centering", forceCenter());
	}

	/** How far from rest: 1 after a change, falling toward 0 as it settles */
	get alpha(): number {
		return this.#simulation.alpha();
	}

	get layout(): Layout {
		return this.#layout;
	}

	/** Whether a tick would move anything */
	get settled(): boolean {
		return this.alpha < this.#simulation.alphaMin();
	}

	/** Ticks so far, to tell a drawing that the buffers have changed */
	get tickCount(): number {
		return this.#tickCount;
	}

	dispose(): void {
		this.#simulation.stop();
	}

	/** Free a vertex that was pinned */
	unpin(vertexId: string): boolean {
		const node = this.#vertexNode(vertexId);
		if (node === undefined) {
			return false;
		}
		node.fx = null;
		node.fy = null;
		return true;
	}

	/** Where a vertex is pinned, or undefined if it is free or not there */
	pinnedAt(vertexId: string): { x: number; y: number } | undefined {
		const node = this.#vertexNode(vertexId);
		return node?.fx != null && node.fy != null
			? { x: node.fx, y: node.fy }
			: undefined;
	}

	/** Hold a vertex in place, as when dragging it. Reheat to let the rest respond. */
	pin(vertexId: string, x: number, y: number): boolean {
		const node = this.#vertexNode(vertexId);
		if (node === undefined) {
			return false;
		}
		node.fx = x;
		node.fy = y;
		return true;
	}

	/** Start moving again, from rest or part way */
	reheat(alpha = 1): void {
		this.#simulation.alpha(alpha);
	}

	/**
	 * Replace the graph. A vertex or edge that was there before keeps where it was,
	 * and a new one starts next to a neighbor that is already placed, so the
	 * layout does not jump. The first graph is spread out in a spiral.
	 *
	 * Reheats the simulation.
	 */
	setGraph(
		vertices: readonly SimulationVertex[],
		edges: readonly SimulationEdge[],
	): GraphChange {
		const vertexById = new Map(vertices.map((vertex) => [vertex.id, vertex]));
		const kept = new Map<string, SimulationEdge>();
		for (const edge of edges) {
			if (vertexById.has(edge.source) && vertexById.has(edge.target)) {
				kept.set(edge.key, edge);
			}
		}
		const previous = this.#nodes;
		const previousVertexCount = this.#vertexNodes.length;
		const nodes = new Map<string, Node>();
		const change: GraphChange = {
			edges: { entered: [], exited: [] },
			vertices: { entered: [], exited: [] },
		};

		// Vertices and rudders
		const vertexNodes: Node[] = [];
		const rudderNodes: Node[] = [];
		const neighbors = new Map<string, string[]>();
		for (const edge of kept.values()) {
			neighbors.set(edge.source, [
				...(neighbors.get(edge.source) ?? []),
				edge.target,
			]);
			neighbors.set(edge.target, [
				...(neighbors.get(edge.target) ?? []),
				edge.source,
			]);
		}
		let spiral = 0;
		for (const vertex of vertexById.values()) {
			let node = previous.get(vertex.id);
			if (node === undefined) {
				node = { id: vertex.id, kind: "vertex" };
				change.vertices.entered.push(vertex.id);
			}
			node.radius = radiusOf(vertex.childCount);
			nodes.set(vertex.id, node);
			vertexNodes.push(node);
		}
		// Place the new ones. With nothing to stay near, spread out as d3 would.
		for (const node of vertexNodes) {
			if (node.x !== undefined) {
				continue;
			}
			const placed = previousVertexCount
				? (neighbors.get(node.id) ?? [])
						.map((id) => nodes.get(id))
						.find((neighbor) => neighbor?.x !== undefined)
				: undefined;
			if (placed) {
				const angle = this.#random() * 2 * Math.PI;
				const distance = Math.max(
					(placed.radius ?? 1) + (node.radius ?? 1),
					MINIMUM_NEW_DISTANCE,
				);
				node.x = (placed.x ?? 0) + Math.cos(angle) * distance;
				node.y = (placed.y ?? 0) + Math.sin(angle) * distance;
			} else {
				const radius = 10 * Math.sqrt(0.5 + spiral);
				const angle = spiral * GOLDEN_ANGLE;
				node.x = radius * Math.cos(angle);
				node.y = radius * Math.sin(angle);
				spiral += 1;
			}
			node.vx = 0;
			node.vy = 0;
		}
		for (const vertexNode of vertexNodes) {
			const rudderId = `${vertexNode.id}-rudder`;
			let node = previous.get(rudderId);
			if (node === undefined) {
				const angle = this.#random() * 2 * Math.PI;
				const distance = vertexNode.radius ?? 1;
				node = {
					id: rudderId,
					kind: "rudder",
					vx: 0,
					vy: 0,
					x: (vertexNode.x ?? 0) + Math.cos(angle) * distance,
					y: (vertexNode.y ?? 0) + Math.sin(angle) * distance,
				};
			}
			node.radius = vertexNode.radius;
			nodes.set(rudderId, node);
			rudderNodes.push(node);
		}

		// Control points and links
		const links: Link[] = vertexNodes.map((vertex, i) => ({
			source: vertex.id,
			target: rudderNodes[i].id,
		}));
		const controlNodes: Node[] = [];
		const layoutEdges: LayoutEdge[] = [];
		const vertexIndex = new Map(vertexNodes.map((node, i) => [node.id, i]));
		for (const edge of kept.values()) {
			const source = vertexIndex.get(edge.source) as number;
			const target = vertexIndex.get(edge.target) as number;
			let node = previous.get(edge.key);
			if (node === undefined) {
				const a = vertexNodes[source];
				const b = vertexNodes[target];
				// Halfway, nudged so that edges between the same pair do not coincide
				node = {
					id: edge.key,
					kind: "control",
					vx: 0,
					vy: 0,
					x: ((a.x ?? 0) + (b.x ?? 0)) / 2 + (this.#random() - 0.5),
					y: ((a.y ?? 0) + (b.y ?? 0)) / 2 + (this.#random() - 0.5),
				};
			}
			nodes.set(edge.key, node);
			layoutEdges.push({
				alias: edge.alias,
				control: controlNodes.length,
				key: edge.key,
				name: edge.name,
				source,
				target,
			});
			controlNodes.push(node);
			links.push({ source: edge.source, target: edge.key });
			links.push({ source: edge.key, target: edge.target });
		}

		// What left
		for (const [id, node] of previous) {
			if (nodes.has(id)) {
				continue;
			}
			if (node.kind === "vertex") {
				change.vertices.exited.push(id);
			} else if (node.kind === "control") {
				change.edges.exited.push(id);
			}
		}
		for (const edge of kept.values()) {
			if (!previous.has(edge.key)) {
				change.edges.entered.push(edge.key);
			}
		}

		this.#nodes = nodes;
		this.#vertexNodes = vertexNodes;
		this.#rudderNodes = rudderNodes;
		this.#controlNodes = controlNodes;
		this.#simulation.nodes([...vertexNodes, ...rudderNodes, ...controlNodes]);
		(
			this.#simulation.force("links") as ReturnType<
				typeof forceLink<Node, Link>
			>
		).links(links);
		const vertexList = [...vertexById.values()];
		this.#layout = {
			childCounts: Uint32Array.from(vertexList, (vertex) => vertex.childCount),
			controls: new Float32Array(controlNodes.length * 2),
			distances: Float32Array.from(vertexList, (vertex) => vertex.distance),
			edges: layoutEdges,
			names: vertexList.map((vertex) => vertex.name),
			radii: Float32Array.from(vertexNodes, (node) => node.radius ?? 1),
			rudders: new Float32Array(rudderNodes.length * 2),
			hasMore: Uint8Array.from(vertexList, (vertex) =>
				vertex.hasMore ? 1 : 0,
			),
			hasVideos: Uint8Array.from(vertexList, (vertex) =>
				vertex.hasVideos ? 1 : 0,
			),
			shapes: Uint8Array.from(vertexList, (vertex) => vertex.shape ?? 0),
			vertexIds: vertexNodes.map((node) => node.id),
			vertexIndex,
			vertices: new Float32Array(vertexNodes.length * 2),
		};
		this.#copyPositions();
		this.reheat();
		return change;
	}

	/**
	 * Step the simulation once, if it is still moving, and update the layout.
	 * Returns whether it did.
	 */
	tick(): boolean {
		if (this.settled) {
			return false;
		}
		this.#simulation.tick();
		this.#tickCount += 1;
		this.#copyPositions();
		return true;
	}

	#copyPositions(): void {
		const { controls, rudders, vertices } = this.#layout;
		copy(this.#vertexNodes, vertices);
		copy(this.#rudderNodes, rudders);
		copy(this.#controlNodes, controls);
	}

	#vertexNode(id: string): Node | undefined {
		const node = this.#nodes.get(id);
		return node?.kind === "vertex" ? node : undefined;
	}
}

const copy = (nodes: readonly Node[], buffer: Float32Array): void => {
	for (let i = 0; i < nodes.length; i++) {
		buffer[2 * i] = nodes[i].x ?? 0;
		buffer[2 * i + 1] = nodes[i].y ?? 0;
	}
};

function emptyLayout(): Layout {
	return {
		childCounts: new Uint32Array(0),
		controls: new Float32Array(0),
		distances: new Float32Array(0),
		edges: [],
		names: [],
		radii: new Float32Array(0),
		rudders: new Float32Array(0),
		hasMore: new Uint8Array(0),
		hasVideos: new Uint8Array(0),
		shapes: new Uint8Array(0),
		vertexIds: [],
		vertexIndex: new Map(),
		vertices: new Float32Array(0),
	};
}
