import type { OrthographicCamera, Scene } from "three";
import { displayRadius } from "./layers/VertexLayer";
import { GraphRenderer } from "./renderer/GraphRenderer";
import {
	boundsOf,
	easeView,
	FIT_PADDING,
	fitView,
	type View,
	viewsMatch,
} from "./renderer/view";
import type { GraphSelection } from "./selection";
import type {
	GraphChange,
	GraphSimulation,
	Layout,
	SimulationEdge,
	SimulationVertex,
} from "./simulation/GraphSimulation";

/**
 * Something drawn from the layout: vertices, edges, labels. Layers add their own
 * objects to the scene, and keep them up to date from the layout.
 */
export interface GraphLayer {
	dispose?(): void;
	/** The graph changed, and ``layout`` is a new one. Called before the first ``update``. */
	setLayout?(layout: Layout, change: GraphChange): void;
	/**
	 * The frame is about to be drawn, with the camera as it will be, and the size of
	 * the viewport in pixels. For what depends on the camera. Return true if
	 * something is still changing, such as a fade, and another frame is wanted.
	 */
	prepare?(
		camera: OrthographicCamera,
		width: number,
		height: number,
	): boolean | undefined;
	/** The vertex under the cursor, by its place in the layout, or -1 for none. */
	setHovered?(index: number): void;
	/**
	 * The edge under the cursor, by its place in the layout, or -1 for none, and how
	 * far along its curve the cursor is, from 0 at its source to 1 at its target.
	 */
	setHoveredEdge?(index: number, t?: number): void;
	/**
	 * The vertex whose videos icon is under the cursor, by its place in the layout,
	 * or -1 for none.
	 */
	setHoveredIcon?(index: number): void;
	/**
	 * The vertex whose videos icon, if it is shown and can be clicked, is at a
	 * world point, by its place in the layout, or -1 for none.
	 *
	 * @param pixel How big a pixel is in world units
	 */
	iconAt?(x: number, y: number, pixel: number): number;
	/**
	 * What is highlighted, by its place in the layout: the vertices, and the edges.
	 * After ``setLayout``, there is none.
	 */
	setHighlighted?(vertices: readonly number[], edges: readonly number[]): void;
	/**
	 * What is selected, by its place in the layout: a vertex, an edge, or both -1
	 * for none. After ``setLayout``, there is none.
	 */
	setSelected?(vertex: number, edge: number): void;
	/** The simulation moved. The layout's buffers have new contents. */
	update?(layout: Layout): void;
}

/** How much of the way to its goal the camera moves each frame */
const EASE = 0.12;

/** How lively the simulation is kept while a vertex is being dragged */
const DRAG_ALPHA = 0.3;

/**
 * Joins a simulation to a renderer: gives the simulation graphs, runs it a tick
 * for each frame while it is moving, tells the layers about it, and keeps the
 * camera on the graph.
 *
 * Knows nothing of React or Redux. It is given its simulation, rather than making
 * one, because loading the simulation is costly, and is better left to whoever
 * decides when.
 */
export class GraphController {
	/** Called when ``autoFit`` changes, for whatever shows whether the camera has been moved */
	onAutoFitChange: ((autoFit: boolean) => void) | undefined;
	readonly renderer: GraphRenderer;
	readonly simulation: GraphSimulation;
	#autoFit = true;
	#disposed = false;
	#hasGraph = false;
	#hovered = -1;
	#hoveredEdge = -1;
	#hoveredEdgeAt = 0;
	#hoveredIcon = -1;
	#highlightedEdgeKeys: readonly string[] = [];
	#highlightedVertexIds: readonly string[] = [];
	#selection: GraphSelection | null = null;
	/** The vertex held in place by being selected */
	#pinned: string | null = null;
	readonly #layers = new Set<GraphLayer>();
	readonly #onDispose: (() => void)[] = [];

	constructor(container: HTMLElement, simulation: GraphSimulation) {
		this.simulation = simulation;
		this.renderer = new GraphRenderer(container, {
			onFrame: this.#onFrame,
			onResize: this.#onResize,
		});
	}

	/** Whether the camera follows the graph as it moves, until something takes over. */
	get autoFit(): boolean {
		return this.#autoFit;
	}

	set autoFit(value: boolean) {
		const changed = value !== this.#autoFit;
		this.#autoFit = value;
		if (value) {
			this.renderer.requestRender();
		}
		if (changed) {
			this.onAutoFitChange?.(value);
		}
	}

	/** The vertex under the cursor, by its place in the layout, or -1 */
	get hoveredEdge(): number {
		return this.#hoveredEdge;
	}

	get hovered(): number {
		return this.#hovered;
	}

	get scene(): Scene {
		return this.renderer.scene;
	}

	addLayer(layer: GraphLayer): () => void {
		this.#layers.add(layer);
		if (this.#hasGraph) {
			layer.setLayout?.(this.simulation.layout, {
				edges: { entered: [], exited: [] },
				vertices: { entered: [], exited: [] },
			});
			layer.setSelected?.(...this.#selected());
			layer.setHighlighted?.(...this.#highlighted());
		}
		this.renderer.requestRender();
		return () => {
			this.#layers.delete(layer);
		};
	}

	/** Run something when this is disposed, such as taking down what it set up. */
	onDispose(callback: () => void): void {
		this.#onDispose.push(callback);
	}

	/**
	 * Hold a vertex at a world point, and keep the simulation moving so that the
	 * rest of the graph follows it.
	 */
	dragVertex(id: string, x: number, y: number): void {
		if (this.simulation.pin(id, x, y)) {
			if (this.simulation.alpha < DRAG_ALPHA) {
				this.simulation.reheat(DRAG_ALPHA);
			}
			this.renderer.requestRender();
		}
	}

	/**
	 * Let go of a vertex that was dragged. It settles with the rest, unless it is
	 * the selected vertex, which stays where it was dropped.
	 */
	releaseVertex(id: string): void {
		if (id !== this.#pinned) {
			this.simulation.unpin(id);
		}
		this.renderer.requestRender();
	}

	dispose(): void {
		if (this.#disposed) {
			return;
		}
		this.#disposed = true;
		for (const callback of this.#onDispose) {
			callback();
		}
		this.#onDispose.length = 0;
		for (const layer of this.#layers) {
			layer.dispose?.();
		}
		this.#layers.clear();
		this.simulation.dispose();
		this.renderer.dispose();
	}

	/** Mark a vertex as under the cursor, by its place in the layout, or none with -1. */
	setHovered(index: number): void {
		if (index === this.#hovered) {
			return;
		}
		this.#hovered = index;
		for (const layer of this.#layers) {
			layer.setHovered?.(index);
		}
		this.renderer.requestRender();
	}

	/**
	 * Mark an edge as under the cursor, by its place in the layout, or none with
	 * -1, and how far along its curve the cursor is, from 0 to 1.
	 */
	setHoveredEdge(index: number, t = 0): void {
		if (
			index === this.#hoveredEdge &&
			(index < 0 || t === this.#hoveredEdgeAt)
		) {
			return;
		}
		this.#hoveredEdge = index;
		this.#hoveredEdgeAt = t;
		for (const layer of this.#layers) {
			layer.setHoveredEdge?.(index, t);
		}
		this.renderer.requestRender();
	}

	/** Mark a vertex's videos icon as under the cursor, by its place in the layout, or none with -1. */
	setHoveredIcon(index: number): void {
		if (index === this.#hoveredIcon) {
			return;
		}
		this.#hoveredIcon = index;
		for (const layer of this.#layers) {
			layer.setHoveredIcon?.(index);
		}
		this.renderer.requestRender();
	}

	/** The vertex whose videos icon is at a world point, by its place in the layout, or -1 */
	iconAt(x: number, y: number, pixel: number): number {
		for (const layer of this.#layers) {
			const index = layer.iconAt?.(x, y, pixel) ?? -1;
			if (index >= 0) {
				return index;
			}
		}
		return -1;
	}

	/** Light up vertices, by ID, and edges, by key. Those not in the graph are left out. */
	setHighlight(
		vertexIds: readonly string[],
		edgeKeys: readonly string[],
	): void {
		this.#highlightedVertexIds = vertexIds;
		this.#highlightedEdgeKeys = edgeKeys;
		this.#applyHighlight();
		this.renderer.requestRender();
	}

	/** What is highlighted as places in the layout: the vertices', and the edges' */
	#highlighted(): [vertices: number[], edges: number[]] {
		const { edges, vertexIndex } = this.simulation.layout;
		const vertices: number[] = [];
		for (const id of this.#highlightedVertexIds) {
			const index = vertexIndex.get(id);
			if (index !== undefined) {
				vertices.push(index);
			}
		}
		const wanted = new Set(this.#highlightedEdgeKeys);
		const found: number[] = [];
		if (wanted.size > 0) {
			edges.forEach(({ key }, i) => {
				if (wanted.has(key)) {
					found.push(i);
				}
			});
		}
		return [vertices, found];
	}

	#applyHighlight(): void {
		const highlighted = this.#highlighted();
		for (const layer of this.#layers) {
			layer.setHighlighted?.(...highlighted);
		}
	}

	/**
	 * Select a vertex or an edge, or with null nothing.
	 *
	 * A selected vertex is pinned where it is, so that the forces cannot move it,
	 * and it can be dragged to somewhere else and stay. Selecting something else,
	 * or nothing, frees it. A vertex selected with ``pinned: false`` is not held.
	 */
	setSelection(selection: GraphSelection | null): void {
		this.#selection = selection;
		this.#pinSelected();
		this.#applySelection();
		this.renderer.requestRender();
	}

	#pinSelected(): void {
		const selection = this.#selection;
		const id =
			selection?.kind === "vertex" && selection.pinned !== false
				? selection.id
				: null;
		if (id === this.#pinned) {
			return;
		}
		if (this.#pinned !== null && this.simulation.unpin(this.#pinned)) {
			// Freed, it may not be where the forces want it, and they have stopped
			if (this.simulation.settled) {
				this.simulation.reheat(DRAG_ALPHA);
			}
		}
		this.#pinned = id;
		if (id !== null) {
			// Where it is held already, if it is being dragged, which the layout
			// may be a frame behind
			const held = this.simulation.pinnedAt(id);
			const { vertexIndex, vertices } = this.simulation.layout;
			const i = vertexIndex.get(id);
			if (held) {
				this.simulation.pin(id, held.x, held.y);
			} else if (i !== undefined) {
				this.simulation.pin(id, vertices[2 * i], vertices[2 * i + 1]);
			}
		}
	}

	/** The selection as places in the layout: a vertex's and an edge's, each -1 if not it */
	#selected(): [vertex: number, edge: number] {
		const { edges, vertexIndex } = this.simulation.layout;
		const selection = this.#selection;
		return [
			selection?.kind === "vertex" ? (vertexIndex.get(selection.id) ?? -1) : -1,
			selection?.kind === "edge"
				? edges.findIndex(({ key }) => key === selection.key)
				: -1,
		];
	}

	#applySelection(): void {
		const selected = this.#selected();
		for (const layer of this.#layers) {
			layer.setSelected?.(...selected);
		}
	}

	/**
	 * Where a vertex is drawn, as the box around it in the page's pixels, as
	 * ``getBoundingClientRect`` gives, or ``undefined`` if the graph has no such
	 * vertex. For whatever points at a vertex from outside the canvas.
	 */
	vertexBox(
		id: string,
	): { height: number; left: number; top: number; width: number } | undefined {
		const { childCounts, radii, shapes, vertexIds, vertices } =
			this.simulation.layout;
		const index = vertexIds.indexOf(id);
		if (index < 0) {
			return undefined;
		}
		const { height, view, width } = this.renderer;
		const reach =
			displayRadius(
				radii[index],
				childCounts[index] > 0,
				1 / view.zoom,
				shapes[index],
			) * view.zoom;
		const canvas = this.renderer.canvas.getBoundingClientRect();
		const x =
			canvas.left + (vertices[2 * index] - view.x) * view.zoom + width / 2;
		const y =
			canvas.top + (vertices[2 * index + 1] - view.y) * view.zoom + height / 2;
		return {
			height: 2 * reach,
			left: x - reach,
			top: y - reach,
			width: 2 * reach,
		};
	}

	/** Put the whole graph in view at once, without easing. */
	fit(): void {
		const target = this.#target();
		if (target) {
			this.renderer.setView(target);
		}
	}

	/** Show a new graph. Whatever was already there stays where it was. */
	setGraph(
		vertices: readonly SimulationVertex[],
		edges: readonly SimulationEdge[],
	): void {
		if (this.#disposed) {
			return;
		}
		const first = !this.#hasGraph;
		const change = this.simulation.setGraph(vertices, edges);
		this.#hasGraph = true;
		// Its places in the layout mean nothing in the new one
		this.#hovered = -1;
		this.#hoveredEdge = -1;
		this.#hoveredIcon = -1;
		for (const layer of this.#layers) {
			layer.setLayout?.(this.simulation.layout, change);
		}
		// What was selected may be in the new graph, and if not is selected no longer
		this.#applySelection();
		this.#applyHighlight();
		this.autoFit = true;
		if (first) {
			this.fit();
		}
		this.renderer.requestRender();
	}

	/**
	 * Bring the camera back to the whole graph, easing to it, and have it follow the
	 * graph again as it moves.
	 */
	resetView(): void {
		this.autoFit = true;
		this.renderer.requestRender();
	}

	#onFrame = (): boolean => {
		if (this.simulation.tick()) {
			for (const layer of this.#layers) {
				layer.update?.(this.simulation.layout);
			}
		}
		const easing = this.#autoFit && this.#followGraph();
		const { camera, height, width } = this.renderer;
		let animating = false;
		for (const layer of this.#layers) {
			animating = layer.prepare?.(camera, width, height) === true || animating;
		}
		return !this.simulation.settled || easing || animating;
	};

	#onResize = (): void => {
		if (this.#autoFit) {
			this.fit();
		}
	};

	/** Move the camera toward the graph. Returns whether it is still moving. */
	#followGraph(): boolean {
		const target = this.#target();
		if (!target) {
			return false;
		}
		const current = this.renderer.view;
		if (viewsMatch(current, target)) {
			return false;
		}
		this.renderer.setView(easeView(current, target, EASE));
		return true;
	}

	#target(): View | undefined {
		const { height, width } = this.renderer;
		const { radii, vertices } = this.simulation.layout;
		const bounds = boundsOf(vertices, radii);
		return bounds && width > 0 && height > 0
			? // Filling the window, which can leave the far edges of the graph off screen
				fitView(bounds, width, height, FIT_PADDING, "cover")
			: undefined;
	}
}
