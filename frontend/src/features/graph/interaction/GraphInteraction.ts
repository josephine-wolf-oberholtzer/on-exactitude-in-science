import type { GraphController } from "../GraphController";
import { panBy, screenToWorld, zoomAt } from "../renderer/view";
import type { GraphSelection } from "../selection";
import { findEdge, findEdgeHit, findVertex } from "./hitTest";

/** Zoom for each pixel of a wheel's travel, and for the same of a trackpad's pinch, which is finer */
const WHEEL_ZOOM_PER_PIXEL = 0.0015;
const PINCH_ZOOM_PER_PIXEL = 0.01;
/** Pixels in a line, for mice whose wheels report lines */
const LINE_PIXELS = 16;
/** Pixels in a page, for the same */
const PAGE_PIXELS = 400;

/** Pixels a press can travel and still be a click, not the start of a drag */
const CLICK_SLOP_PIXELS = 4;

export interface GraphInteractionOptions {
	/** Called with the id of a vertex that was double-clicked */
	onOpenVertex?: (id: string) => void;
	/** Called with the id of a vertex whose videos icon was clicked */
	onOpenVideos?: (id: string) => void;
	/**
	 * Called with what was clicked, a vertex or an edge, or with null for the
	 * background
	 */
	onSelect?: (selection: GraphSelection | null) => void;
}

type Mode =
	| { kind: "idle" }
	| { kind: "pan" }
	| { kind: "drag"; id: string; pointer: number }
	| { kind: "icon" }
	| { kind: "pinch" };

interface Point {
	x: number;
	y: number;
}

/**
 * Pan, zoom, hover and drag on the graph's canvas, with a mouse, a trackpad or
 * fingers.
 *
 * - Wheel or pinch zooms toward the cursor.
 * - Dragging empty space pans, and two fingers pan and pinch at once.
 * - Over a vertex, the vertex is hovered, and dragging it moves it, while the rest
 *   of the graph follows it.
 *
 * - Clicking a vertex or an edge selects it, and clicking the background selects
 *   nothing, by ``onSelect``. A press that moves is a drag, and is not a click, but
 *   what is dragged is selected once it moves.
 * - Double-clicking a vertex opens it, by ``onOpenVertex``.
 * - The videos icon beside a selected vertex is hovered like a vertex is, and
 *   clicking it opens the vertex's videos, by ``onOpenVideos``. A press on it does
 *   not pan or drag.
 *
 * The first thing the user does with the camera ends its following the graph.
 */
export class GraphInteraction {
	readonly #canvas: HTMLCanvasElement;
	readonly #controller: GraphController;
	/** Where the main pointer went down, until it travels too far to be a click */
	#down: Point | undefined;
	readonly #onOpenVertex: ((id: string) => void) | undefined;
	readonly #onOpenVideos: ((id: string) => void) | undefined;
	readonly #onSelect: ((selection: GraphSelection | null) => void) | undefined;
	#mode: Mode = { kind: "idle" };
	readonly #pointers = new Map<number, Point>();

	constructor(
		controller: GraphController,
		{ onOpenVertex, onOpenVideos, onSelect }: GraphInteractionOptions = {},
	) {
		this.#controller = controller;
		this.#onOpenVertex = onOpenVertex;
		this.#onOpenVideos = onOpenVideos;
		this.#onSelect = onSelect;
		this.#canvas = controller.renderer.canvas;
		const canvas = this.#canvas;
		canvas.addEventListener("pointerdown", this.#onPointerDown);
		canvas.addEventListener("pointermove", this.#onPointerMove);
		canvas.addEventListener("pointerup", this.#onPointerUp);
		canvas.addEventListener("pointercancel", this.#onPointerUp);
		canvas.addEventListener("pointerleave", this.#onPointerLeave);
		canvas.addEventListener("dblclick", this.#onDoubleClick);
		// Not passive, so that the page does not scroll or zoom instead
		canvas.addEventListener("wheel", this.#onWheel, { passive: false });
		this.#setCursor();
		controller.onDispose(() => this.dispose());
	}

	dispose(): void {
		const canvas = this.#canvas;
		canvas.removeEventListener("pointerdown", this.#onPointerDown);
		canvas.removeEventListener("pointermove", this.#onPointerMove);
		canvas.removeEventListener("pointerup", this.#onPointerUp);
		canvas.removeEventListener("pointercancel", this.#onPointerUp);
		canvas.removeEventListener("pointerleave", this.#onPointerLeave);
		canvas.removeEventListener("dblclick", this.#onDoubleClick);
		canvas.removeEventListener("wheel", this.#onWheel);
		this.#pointers.clear();
		this.#mode = { kind: "idle" };
	}

	/** Where an event is, in pixels from the canvas's top left */
	#at(event: MouseEvent): Point {
		const rect = this.#canvas.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	/** The world point under a point on the screen */
	#world(point: Point): Point {
		const { height, view, width } = this.#controller.renderer;
		return screenToWorld(view, width, height, point.x, point.y);
	}

	/** The vertex under a point on the screen, by its place in the layout, or -1 */
	#vertexAt(point: Point): number {
		const { view } = this.#controller.renderer;
		const world = this.#world(point);
		return findVertex(
			this.#controller.simulation.layout,
			world.x,
			world.y,
			1 / view.zoom,
		);
	}

	/** The edge under a point on the screen, by its place in the layout, or -1 */
	#edgeAt(point: Point): number {
		const world = this.#world(point);
		return findEdge(
			this.#controller.simulation.layout,
			world.x,
			world.y,
			1 / this.#controller.renderer.view.zoom,
		);
	}

	/** The vertex whose videos icon is under a point on the screen, by its place in the layout, or -1 */
	#iconAt(point: Point): number {
		const world = this.#world(point);
		return this.#controller.iconAt(
			world.x,
			world.y,
			1 / this.#controller.renderer.view.zoom,
		);
	}

	/**
	 * Hover nothing, a vertex, an edge, at how far along its curve, or a vertex's
	 * videos icon, by its place in the layout
	 */
	#hoverOnly(vertex: number, edge = -1, icon = -1, t = 0): void {
		this.#controller.setHovered(vertex);
		this.#controller.setHoveredEdge(edge, t);
		this.#controller.setHoveredIcon(icon);
	}

	#setCursor(hovering = false): void {
		const { kind } = this.#mode;
		this.#canvas.style.cursor =
			kind === "pan" || kind === "drag" || kind === "pinch"
				? "grabbing"
				: hovering || kind === "icon"
					? "pointer"
					: "grab";
	}

	/** Hover whatever is at a point, a vertex before an edge, when no button is down */
	#hover(point: Point): void {
		const icon = this.#iconAt(point);
		if (icon >= 0) {
			this.#hoverOnly(-1, -1, icon);
			this.#setCursor(true);
			return;
		}
		const vertex = this.#vertexAt(point);
		const world = this.#world(point);
		const hit =
			vertex >= 0
				? null
				: findEdgeHit(
						this.#controller.simulation.layout,
						world.x,
						world.y,
						1 / this.#controller.renderer.view.zoom,
					);
		this.#hoverOnly(vertex, hit?.index ?? -1, -1, hit?.t ?? 0);
		this.#setCursor(vertex >= 0 || hit !== null);
	}

	#onPointerDown = (event: PointerEvent): void => {
		// The main button, or a finger or pen
		if (event.pointerType === "mouse" && event.button !== 0) {
			return;
		}
		const point = this.#at(event);
		this.#pointers.set(event.pointerId, point);
		this.#down = this.#pointers.size === 1 ? point : undefined;
		this.#canvas.setPointerCapture?.(event.pointerId);
		if (this.#mode.kind === "drag") {
			// A second finger does not take the vertex from the first
			return;
		}
		this.#controller.autoFit = false;
		if (this.#pointers.size >= 2) {
			this.#mode = { kind: "pinch" };
		} else if (this.#iconAt(point) >= 0) {
			this.#mode = { kind: "icon" };
			this.#hoverOnly(-1, -1, this.#iconAt(point));
		} else {
			const index = this.#vertexAt(point);
			const { vertexIds } = this.#controller.simulation.layout;
			if (index >= 0) {
				const id = vertexIds[index];
				this.#mode = { id, kind: "drag", pointer: event.pointerId };
				this.#hoverOnly(index);
				const world = this.#world(point);
				this.#controller.dragVertex(id, world.x, world.y);
			} else {
				this.#mode = { kind: "pan" };
				this.#hoverOnly(-1);
			}
		}
		this.#setCursor();
	};

	#onPointerMove = (event: PointerEvent): void => {
		const point = this.#at(event);
		const previous = this.#pointers.get(event.pointerId);
		const mode = this.#mode;
		if (previous === undefined) {
			// Nothing is held, so the pointer is only passing over. Touches do not hover.
			if (event.pointerType !== "touch") {
				this.#hover(point);
			}
			return;
		}
		if (
			this.#down &&
			Math.hypot(point.x - this.#down.x, point.y - this.#down.y) >
				CLICK_SLOP_PIXELS
		) {
			this.#down = undefined;
			if (mode.kind === "drag") {
				// What is dragged is selected, and stays so, and pinned where it is dropped
				this.#onSelect?.({ id: mode.id, kind: "vertex" });
			}
		}
		const { renderer } = this.#controller;
		if (mode.kind === "drag") {
			if (event.pointerId === mode.pointer) {
				const world = this.#world(point);
				this.#controller.dragVertex(mode.id, world.x, world.y);
			}
		} else if (mode.kind === "pan") {
			renderer.setView(
				panBy(renderer.view, point.x - previous.x, point.y - previous.y),
			);
		} else if (mode.kind === "pinch") {
			const other = [...this.#pointers].find(
				([id]) => id !== event.pointerId,
			)?.[1];
			if (other === undefined) {
				return;
			}
			// The pinch's middle and width, before and after this finger moved
			const before = {
				x: (previous.x + other.x) / 2,
				y: (previous.y + other.y) / 2,
			};
			const after = { x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 };
			const ratio =
				Math.hypot(point.x - other.x, point.y - other.y) /
				Math.max(Math.hypot(previous.x - other.x, previous.y - other.y), 1);
			let view = panBy(renderer.view, after.x - before.x, after.y - before.y);
			view = zoomAt(
				view,
				renderer.width,
				renderer.height,
				after.x,
				after.y,
				ratio,
			);
			renderer.setView(view);
		}
		this.#pointers.set(event.pointerId, point);
	};

	#onPointerUp = (event: PointerEvent): void => {
		if (!this.#pointers.delete(event.pointerId)) {
			return;
		}
		this.#canvas.releasePointerCapture?.(event.pointerId);
		const mode = this.#mode;
		// The only pointer, let go without having gone far from where it came down
		if (
			event.type === "pointerup" &&
			this.#pointers.size === 0 &&
			this.#down !== undefined &&
			(mode.kind === "drag" || mode.kind === "pan")
		) {
			this.#click(this.#at(event));
		}
		if (
			event.type === "pointerup" &&
			this.#pointers.size === 0 &&
			this.#down !== undefined &&
			mode.kind === "icon"
		) {
			const index = this.#iconAt(this.#at(event));
			if (index >= 0) {
				this.#onOpenVideos?.(
					this.#controller.simulation.layout.vertexIds[index],
				);
			}
		}
		if (mode.kind === "icon") {
			if (this.#pointers.size === 0) {
				this.#mode = { kind: "idle" };
			}
		} else if (mode.kind === "drag") {
			if (event.pointerId === mode.pointer) {
				this.#controller.releaseVertex(mode.id);
				this.#mode = { kind: "idle" };
			}
		} else if (this.#pointers.size === 1) {
			// One finger of a pinch is left, and goes on panning
			this.#mode = { kind: "pan" };
		} else if (this.#pointers.size === 0) {
			this.#mode = { kind: "idle" };
		}
		if (this.#mode.kind === "idle") {
			if (event.pointerType === "touch") {
				this.#hoverOnly(-1);
				this.#setCursor();
			} else {
				this.#hover(this.#at(event));
			}
		}
	};

	/** Select what is at a point: a vertex, or else an edge, or else nothing */
	#click(point: Point): void {
		if (!this.#onSelect) {
			return;
		}
		const { layout } = this.#controller.simulation;
		const vertex = this.#vertexAt(point);
		if (vertex >= 0) {
			this.#onSelect({ id: layout.vertexIds[vertex], kind: "vertex" });
			return;
		}
		const edge = this.#edgeAt(point);
		this.#onSelect(
			edge >= 0 ? { key: layout.edges[edge].key, kind: "edge" } : null,
		);
	}

	#onDoubleClick = (event: MouseEvent): void => {
		// A press that went on to drag something is not a click, and neither is a second finger
		if (this.#down === undefined || this.#pointers.size > 0) {
			return;
		}
		const index = this.#vertexAt(this.#at(event));
		if (index >= 0) {
			this.#onOpenVertex?.(this.#controller.simulation.layout.vertexIds[index]);
		}
	};

	#onPointerLeave = (): void => {
		if (this.#mode.kind === "idle") {
			this.#hoverOnly(-1);
			this.#setCursor();
		}
	};

	#onWheel = (event: WheelEvent): void => {
		event.preventDefault();
		const lines = event.deltaMode === 1 ? LINE_PIXELS : 1;
		const pixels = event.deltaMode === 2 ? PAGE_PIXELS : lines;
		// A pinch on a trackpad arrives as a wheel with ctrl held
		const rate = event.ctrlKey ? PINCH_ZOOM_PER_PIXEL : WHEEL_ZOOM_PER_PIXEL;
		const factor = Math.exp(-event.deltaY * pixels * rate);
		const point = this.#at(event);
		const { renderer } = this.#controller;
		this.#controller.autoFit = false;
		renderer.setView(
			zoomAt(
				renderer.view,
				renderer.width,
				renderer.height,
				point.x,
				point.y,
				factor,
			),
		);
		// What is under the cursor has moved
		if (this.#mode.kind === "idle") {
			this.#hover(point);
		}
	};
}
