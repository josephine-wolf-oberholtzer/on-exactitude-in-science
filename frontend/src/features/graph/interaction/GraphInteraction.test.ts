/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	FakeResizeObserver,
	FakeWebGLRenderer,
	sizedContainer,
} from "../../../test/fakeThree";
import { GraphController } from "../GraphController";
import { screenToWorld } from "../renderer/view";
import type { GraphSelection } from "../selection";
import {
	GraphSimulation,
	type SimulationEdge,
	type SimulationVertex,
} from "../simulation/GraphSimulation";
import { GraphInteraction } from "./GraphInteraction";

// The simulation inflates its WebAssembly with a Blob stream, which jsdom's Blob lacks
vi.hoisted(async () => {
	globalThis.Blob = (await import("node:buffer")).Blob as typeof Blob;
});

vi.mock("three", async (importOriginal) =>
	(await import("../../../test/fakeThree")).fakeThree(await importOriginal()),
);

const WIDTH = 800;
const HEIGHT = 600;

const vertices: SimulationVertex[] = [
	{ childCount: 0, distance: 0, id: "a1", name: "a1" },
	{ childCount: 0, distance: 1, id: "a2", name: "a2" },
	{ childCount: 0, distance: 1, id: "a3", name: "a3" },
];
const edges: SimulationEdge[] = [
	{ alias: false, key: "a1|a2|1|Member Of", source: "a1", target: "a2" },
];

beforeEach(() => {
	vi.useFakeTimers({
		toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
	});
	vi.stubGlobal("ResizeObserver", FakeResizeObserver);
	FakeResizeObserver.instances = [];
	FakeWebGLRenderer.instances = [];
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

const setup = (
	onOpenVertex?: (id: string) => void,
	onSelect?: (selection: GraphSelection | null) => void,
	onOpenVideos?: (id: string) => void,
) => {
	const controller = new GraphController(
		sizedContainer(WIDTH, HEIGHT),
		new GraphSimulation(),
	);
	controller.setGraph(vertices, edges);
	// A graph this small is fitted at the greatest zoom, which leaves no room to zoom in
	controller.renderer.setView({ x: 0, y: 0, zoom: 1 });
	const interaction = new GraphInteraction(controller, {
		onOpenVertex,
		onOpenVideos,
		onSelect,
	});
	const canvas = controller.renderer.canvas;
	return { canvas, controller, interaction };
};

/** Where a vertex is on the screen */
const screenOf = (controller: GraphController, id: string) => {
	const { layout } = controller.simulation;
	const i = layout.vertexIndex.get(id) as number;
	const { view } = controller.renderer;
	return {
		x: WIDTH / 2 + (layout.vertices[2 * i] - view.x) * view.zoom,
		y: HEIGHT / 2 + (layout.vertices[2 * i + 1] - view.y) * view.zoom,
	};
};

/** Where an edge is on the screen, halfway along its curve */
const edgeMiddle = (controller: GraphController, index: number) => {
	const { layout } = controller.simulation;
	const edge = layout.edges[index];
	const { view } = controller.renderer;
	const at = (n: number, k: number) => layout.vertices[2 * n + k];
	const bend = (k: number) =>
		edge.alias
			? (at(edge.source, k) + at(edge.target, k)) / 2
			: layout.controls[2 * edge.control + k];
	const world = (k: number) =>
		0.25 * at(edge.source, k) + 0.5 * bend(k) + 0.25 * at(edge.target, k);
	return {
		x: WIDTH / 2 + (world(0) - view.x) * view.zoom,
		y: HEIGHT / 2 + (world(1) - view.y) * view.zoom,
	};
};

const positionOf = (controller: GraphController, id: string) => {
	const { layout } = controller.simulation;
	const i = layout.vertexIndex.get(id) as number;
	return [layout.vertices[2 * i], layout.vertices[2 * i + 1]];
};

interface PointerInit {
	button?: number;
	pointerId?: number;
	pointerType?: string;
}

const pointer = (
	canvas: HTMLElement,
	type: string,
	x: number,
	y: number,
	{ button = 0, pointerId = 1, pointerType = "mouse" }: PointerInit = {},
) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		button,
		cancelable: true,
		clientX: x,
		clientY: y,
	});
	Object.assign(event, { pointerId, pointerType });
	canvas.dispatchEvent(event);
};

const wheel = (
	canvas: HTMLElement,
	x: number,
	y: number,
	init: WheelEventInit,
) => {
	const event = new WheelEvent("wheel", {
		bubbles: true,
		cancelable: true,
		clientX: x,
		clientY: y,
		...init,
	});
	canvas.dispatchEvent(event);
	return event;
};

// Corners are padding, with no vertex in them
const EMPTY = { x: 10, y: 10 };

describe("GraphInteraction", () => {
	describe("zoom", () => {
		it("zooms toward the cursor, and stops following the graph", () => {
			const { canvas, controller } = setup();
			const before = controller.renderer.view;
			const world = screenToWorld(before, WIDTH, HEIGHT, 200, 150);
			wheel(canvas, 200, 150, { deltaY: -200 });
			const after = controller.renderer.view;
			expect(after.zoom).toBeGreaterThan(before.zoom);
			const still = screenToWorld(after, WIDTH, HEIGHT, 200, 150);
			expect(still.x).toBeCloseTo(world.x);
			expect(still.y).toBeCloseTo(world.y);
			expect(controller.autoFit).toBe(false);
			controller.dispose();
		});

		it("zooms out for the other way", () => {
			const { canvas, controller } = setup();
			const before = controller.renderer.view.zoom;
			wheel(canvas, 400, 300, { deltaY: 200 });
			expect(controller.renderer.view.zoom).toBeLessThan(before);
			controller.dispose();
		});

		it("keeps the page from scrolling", () => {
			const { canvas, controller } = setup();
			expect(wheel(canvas, 400, 300, { deltaY: 10 }).defaultPrevented).toBe(
				true,
			);
			controller.dispose();
		});

		it("takes a trackpad pinch, which is ctrl and a wheel, as finer", () => {
			const a = setup();
			const start = a.controller.renderer.view.zoom;
			wheel(a.canvas, 400, 300, { deltaY: -10 });
			const wheelZoom = a.controller.renderer.view.zoom / start;
			a.controller.dispose();
			const b = setup();
			wheel(b.canvas, 400, 300, { ctrlKey: true, deltaY: -10 });
			expect(b.controller.renderer.view.zoom / start).toBeGreaterThan(
				wheelZoom,
			);
			b.controller.dispose();
		});

		it("counts a wheel that moves in lines as many pixels", () => {
			const a = setup();
			wheel(a.canvas, 400, 300, { deltaMode: 0, deltaY: -3 });
			const pixels = a.controller.renderer.view.zoom;
			a.controller.dispose();
			const b = setup();
			wheel(b.canvas, 400, 300, { deltaMode: 1, deltaY: -3 });
			expect(b.controller.renderer.view.zoom).toBeGreaterThan(pixels);
			b.controller.dispose();
		});
	});

	describe("pan", () => {
		it("drags the graph with the pointer, and stops following it", () => {
			const { canvas, controller } = setup();
			const before = controller.renderer.view;
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y);
			pointer(canvas, "pointermove", EMPTY.x + 30, EMPTY.y - 20);
			const after = controller.renderer.view;
			expect(after.x).toBeCloseTo(before.x - 30 / before.zoom);
			expect(after.y).toBeCloseTo(before.y + 20 / before.zoom);
			expect(after.zoom).toBe(before.zoom);
			expect(controller.autoFit).toBe(false);
			controller.dispose();
		});

		it("stops when the pointer is let go", () => {
			const { canvas, controller } = setup();
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y);
			pointer(canvas, "pointerup", EMPTY.x, EMPTY.y);
			const view = controller.renderer.view;
			pointer(canvas, "pointermove", EMPTY.x + 50, EMPTY.y + 50);
			expect(controller.renderer.view).toBe(view);
			controller.dispose();
		});

		it("is only for the main button", () => {
			const { canvas, controller } = setup();
			const view = controller.renderer.view;
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y, { button: 2 });
			pointer(canvas, "pointermove", EMPTY.x + 50, EMPTY.y);
			expect(controller.renderer.view).toBe(view);
			expect(controller.autoFit).toBe(true);
			controller.dispose();
		});

		it("shows a hand, closed while dragging", () => {
			const { canvas, controller } = setup();
			expect(canvas.style.cursor).toBe("grab");
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y);
			expect(canvas.style.cursor).toBe("grabbing");
			pointer(canvas, "pointerup", EMPTY.x, EMPTY.y);
			expect(canvas.style.cursor).toBe("grab");
			controller.dispose();
		});
	});

	describe("hover", () => {
		it("hovers the vertex under the pointer, and points at it", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointermove", at.x, at.y);
			expect(controller.hovered).toBe(
				controller.simulation.layout.vertexIndex.get("a2"),
			);
			expect(canvas.style.cursor).toBe("pointer");
			controller.dispose();
		});

		it("hovers an edge under the pointer, and points at it, where there is no vertex", () => {
			const { canvas, controller } = setup();
			const at = edgeMiddle(controller, 0);
			pointer(canvas, "pointermove", at.x, at.y);
			expect(controller.hovered).toBe(-1);
			expect(controller.hoveredEdge).toBe(0);
			expect(canvas.style.cursor).toBe("pointer");
			pointer(canvas, "pointermove", EMPTY.x, EMPTY.y);
			expect(controller.hoveredEdge).toBe(-1);
			expect(canvas.style.cursor).toBe("grab");
			controller.dispose();
		});

		it("hovers a vertex rather than an edge that ends at it", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a1");
			pointer(canvas, "pointermove", at.x, at.y);
			expect(controller.hovered).toBeGreaterThanOrEqual(0);
			expect(controller.hoveredEdge).toBe(-1);
			controller.dispose();
		});

		it("lets go of an edge when the pointer leaves the canvas, or a press starts a pan or a drag", () => {
			const { canvas, controller } = setup();
			const at = edgeMiddle(controller, 0);
			pointer(canvas, "pointermove", at.x, at.y);
			pointer(canvas, "pointerleave", at.x, at.y);
			expect(controller.hoveredEdge).toBe(-1);
			pointer(canvas, "pointermove", at.x, at.y);
			expect(controller.hoveredEdge).toBe(0);
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y);
			expect(controller.hoveredEdge).toBe(-1);
			controller.dispose();
		});

		it("is not by touch", () => {
			const { canvas, controller } = setup();
			const at = edgeMiddle(controller, 0);
			pointer(canvas, "pointermove", at.x, at.y, { pointerType: "touch" });
			expect(controller.hoveredEdge).toBe(-1);
			controller.dispose();
		});

		it("lets go of it when the pointer moves off, or out of the canvas", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointermove", at.x, at.y);
			pointer(canvas, "pointermove", EMPTY.x, EMPTY.y);
			expect(controller.hovered).toBe(-1);
			expect(canvas.style.cursor).toBe("grab");
			pointer(canvas, "pointermove", at.x, at.y);
			pointer(canvas, "pointerleave", at.x, at.y);
			expect(controller.hovered).toBe(-1);
			controller.dispose();
		});

		it("is not by touch, which has no pointer to hover with", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointermove", at.x, at.y, { pointerType: "touch" });
			expect(controller.hovered).toBe(-1);
			controller.dispose();
		});

		it("follows the vertex under the cursor as the view zooms", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a1");
			pointer(canvas, "pointermove", at.x, at.y);
			const first = controller.hovered;
			expect(first).toBeGreaterThanOrEqual(0);
			// Zoomed from a point far off, the vertex is no longer under the cursor
			wheel(canvas, EMPTY.x, EMPTY.y, { deltaY: -1500 });
			expect(controller.hovered).not.toBe(first);
			controller.dispose();
		});
	});

	describe("drag", () => {
		it("moves the vertex with the pointer, and not the view", () => {
			const { canvas, controller } = setup();
			const view = controller.renderer.view;
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", at.x, at.y);
			expect(canvas.style.cursor).toBe("grabbing");
			pointer(canvas, "pointermove", at.x + 100, at.y + 50);
			// The simulation moves it where it was put, on its next tick
			vi.advanceTimersToNextFrame();
			const target = screenToWorld(view, WIDTH, HEIGHT, at.x + 100, at.y + 50);
			const [x, y] = positionOf(controller, "a2");
			expect(x).toBeCloseTo(target.x, 3);
			expect(y).toBeCloseTo(target.y, 3);
			expect(controller.renderer.view).toBe(view);
			controller.dispose();
		});

		it("hovers the vertex, and wakes the simulation", () => {
			const { canvas, controller } = setup();
			frames(900);
			expect(controller.simulation.settled).toBe(true);
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", at.x, at.y);
			expect(controller.hovered).toBe(
				controller.simulation.layout.vertexIndex.get("a2"),
			);
			expect(controller.simulation.settled).toBe(false);
			controller.dispose();
		});

		it("lets the vertex go on release", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", at.x, at.y);
			pointer(canvas, "pointermove", at.x + 100, at.y);
			frames(2);
			const [held] = positionOf(controller, "a2");
			pointer(canvas, "pointerup", at.x + 100, at.y);
			frames(40);
			expect(positionOf(controller, "a2")[0]).not.toBe(held);
			controller.dispose();
		});

		it("stops following the graph with the camera", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", at.x, at.y);
			expect(controller.autoFit).toBe(false);
			controller.dispose();
		});

		it("is not taken by a second finger", () => {
			const { canvas, controller } = setup();
			const at = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", at.x, at.y, {
				pointerId: 1,
				pointerType: "touch",
			});
			const view = controller.renderer.view;
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y, {
				pointerId: 2,
				pointerType: "touch",
			});
			pointer(canvas, "pointermove", EMPTY.x + 40, EMPTY.y, {
				pointerId: 2,
				pointerType: "touch",
			});
			expect(controller.renderer.view).toBe(view);
			controller.dispose();
		});
	});

	describe("pinch", () => {
		const touch = (id: number) => ({ pointerId: id, pointerType: "touch" });

		it("zooms by how much the fingers spread, around their middle", () => {
			const { canvas, controller } = setup();
			const before = controller.renderer.view;
			pointer(canvas, "pointerdown", 20, 20, touch(1));
			pointer(canvas, "pointerdown", 100, 20, touch(2));
			const world = screenToWorld(before, WIDTH, HEIGHT, 60, 20);
			pointer(canvas, "pointermove", 180, 20, touch(2));
			const after = controller.renderer.view;
			// 80 pixels apart, and then 160
			expect(after.zoom / before.zoom).toBeCloseTo(2);
			// The middle moved 40 pixels right, and the world with it
			const moved = screenToWorld(after, WIDTH, HEIGHT, 100, 20);
			expect(moved.x).toBeCloseTo(world.x);
			expect(moved.y).toBeCloseTo(world.y);
			expect(controller.autoFit).toBe(false);
			controller.dispose();
		});

		it("goes on as a pan with the finger that is left", () => {
			const { canvas, controller } = setup();
			pointer(canvas, "pointerdown", 20, 20, touch(1));
			pointer(canvas, "pointerdown", 100, 20, touch(2));
			pointer(canvas, "pointerup", 100, 20, touch(2));
			const before = controller.renderer.view;
			pointer(canvas, "pointermove", 60, 20, touch(1));
			const after = controller.renderer.view;
			expect(after.zoom).toBe(before.zoom);
			expect(after.x).toBeCloseTo(before.x - 40 / before.zoom);
			controller.dispose();
		});
	});

	describe("selection", () => {
		const click = (
			canvas: HTMLElement,
			x: number,
			y: number,
			init?: PointerInit,
		) => {
			pointer(canvas, "pointerdown", x, y, init);
			pointer(canvas, "pointerup", x, y, init);
		};

		it("selects a vertex that is clicked", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			const { x, y } = screenOf(controller, "a2");
			click(canvas, x, y);
			expect(onSelect).toHaveBeenCalledTimes(1);
			expect(onSelect).toHaveBeenCalledWith({ id: "a2", kind: "vertex" });
			controller.dispose();
		});

		it("selects an edge that is clicked, away from any vertex", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			const { x, y } = edgeMiddle(controller, 0);
			click(canvas, x, y);
			expect(onSelect).toHaveBeenCalledWith({
				key: "a1|a2|1|Member Of",
				kind: "edge",
			});
			controller.dispose();
		});

		it("prefers a vertex to an edge that runs under it", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			// The edge ends at the vertex
			const { x, y } = screenOf(controller, "a1");
			click(canvas, x, y);
			expect(onSelect).toHaveBeenCalledWith({ id: "a1", kind: "vertex" });
			controller.dispose();
		});

		it("selects nothing when the background is clicked", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			click(canvas, EMPTY.x, EMPTY.y);
			expect(onSelect).toHaveBeenCalledWith(null);
			controller.dispose();
		});

		it("takes a press that jitters a pixel or two for a click", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			const { x, y } = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", x, y);
			pointer(canvas, "pointermove", x + 2, y + 1);
			pointer(canvas, "pointerup", x + 2, y + 1);
			expect(onSelect).toHaveBeenCalledWith({ id: "a2", kind: "vertex" });
			controller.dispose();
		});

		it("selects a vertex when it is dragged, once, and not by panning", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			const { x, y } = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", x, y);
			expect(onSelect).not.toHaveBeenCalled();
			pointer(canvas, "pointermove", x + 30, y);
			pointer(canvas, "pointermove", x + 60, y);
			pointer(canvas, "pointerup", x + 60, y);
			expect(onSelect).toHaveBeenCalledTimes(1);
			expect(onSelect).toHaveBeenCalledWith({ id: "a2", kind: "vertex" });
			onSelect.mockClear();
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y);
			pointer(canvas, "pointermove", EMPTY.x + 40, EMPTY.y);
			pointer(canvas, "pointerup", EMPTY.x + 40, EMPTY.y);
			expect(onSelect).not.toHaveBeenCalled();
			controller.dispose();
		});

		it("does not select by a pinch, nor by a press that is cancelled", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			const touch = (id: number) => ({ pointerId: id, pointerType: "touch" });
			pointer(canvas, "pointerdown", 20, 20, touch(1));
			pointer(canvas, "pointerdown", 100, 20, touch(2));
			pointer(canvas, "pointerup", 100, 20, touch(2));
			pointer(canvas, "pointerup", 20, 20, touch(1));
			pointer(canvas, "pointerdown", 20, 20);
			pointer(canvas, "pointercancel", 20, 20);
			expect(onSelect).not.toHaveBeenCalled();
			controller.dispose();
		});

		it("selects by a tap of a finger", () => {
			const onSelect = vi.fn();
			const { canvas, controller } = setup(undefined, onSelect);
			const { x, y } = screenOf(controller, "a3");
			click(canvas, x, y, { pointerId: 5, pointerType: "touch" });
			expect(onSelect).toHaveBeenCalledWith({ id: "a3", kind: "vertex" });
			controller.dispose();
		});

		it("needs no listener", () => {
			const { canvas, controller } = setup();
			expect(() => click(canvas, EMPTY.x, EMPTY.y)).not.toThrow();
			controller.dispose();
		});
	});

	describe("double-click", () => {
		const doubleClick = (canvas: HTMLElement, x: number, y: number) => {
			for (let i = 0; i < 2; i++) {
				pointer(canvas, "pointerdown", x, y);
				pointer(canvas, "pointerup", x, y);
				canvas.dispatchEvent(
					new MouseEvent("dblclick", { bubbles: true, clientX: x, clientY: y }),
				);
			}
		};

		it("opens the vertex under the pointer", () => {
			const open = vi.fn();
			const { canvas, controller } = setup(open);
			const { x, y } = screenOf(controller, "a2");
			doubleClick(canvas, x, y);
			expect(open).toHaveBeenCalledWith("a2");
			controller.dispose();
		});

		it("does nothing on empty space", () => {
			const open = vi.fn();
			const { canvas, controller } = setup(open);
			doubleClick(canvas, EMPTY.x, EMPTY.y);
			expect(open).not.toHaveBeenCalled();
			controller.dispose();
		});

		it("does not open a vertex that was being dragged", () => {
			const open = vi.fn();
			const { canvas, controller } = setup(open);
			const { x, y } = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", x, y);
			pointer(canvas, "pointermove", x + 30, y);
			pointer(canvas, "pointerup", x + 30, y);
			const moved = screenOf(controller, "a2");
			canvas.dispatchEvent(
				new MouseEvent("dblclick", {
					bubbles: true,
					clientX: moved.x,
					clientY: moved.y,
				}),
			);
			expect(open).not.toHaveBeenCalled();
			controller.dispose();
		});

		it("is a click that jitters a pixel or two still", () => {
			const open = vi.fn();
			const { canvas, controller } = setup(open);
			const { x, y } = screenOf(controller, "a2");
			pointer(canvas, "pointerdown", x, y);
			pointer(canvas, "pointermove", x + 2, y + 1);
			pointer(canvas, "pointerup", x + 2, y + 1);
			canvas.dispatchEvent(
				new MouseEvent("dblclick", { bubbles: true, clientX: x, clientY: y }),
			);
			expect(open).toHaveBeenCalledWith("a2");
			controller.dispose();
		});

		it("needs no listener", () => {
			const { canvas, controller } = setup();
			const { x, y } = screenOf(controller, "a2");
			expect(() => doubleClick(canvas, x, y)).not.toThrow();
			controller.dispose();
		});
	});

	describe("dispose", () => {
		it("takes its listeners from the canvas with the controller", () => {
			const { canvas, controller } = setup();
			controller.dispose();
			const view = controller.renderer.view;
			wheel(canvas, 400, 300, { deltaY: -500 });
			pointer(canvas, "pointerdown", EMPTY.x, EMPTY.y);
			pointer(canvas, "pointermove", EMPTY.x + 50, EMPTY.y);
			expect(controller.renderer.view).toBe(view);
		});
	});

	describe("videos icon", () => {
		// A layer with an icon at world (100, 100), which is at (500, 400) on the screen
		const withIcon = () => {
			const onOpenVideos = vi.fn();
			const onSelect = vi.fn();
			const made = setup(undefined, onSelect, onOpenVideos);
			const setHoveredIcon = vi.fn();
			made.controller.addLayer({
				iconAt: (x, y) => (Math.hypot(x - 100, y - 100) <= 10 ? 1 : -1),
				setHoveredIcon,
			});
			return { ...made, onOpenVideos, onSelect, setHoveredIcon };
		};

		it("is hovered over, with the pointer cursor, and not once the pointer leaves it", () => {
			const { canvas, setHoveredIcon } = withIcon();
			pointer(canvas, "pointermove", 500, 400);
			expect(setHoveredIcon).toHaveBeenLastCalledWith(1);
			expect(canvas.style.cursor).toBe("pointer");
			pointer(canvas, "pointermove", 700, 100);
			expect(setHoveredIcon).toHaveBeenLastCalledWith(-1);
			expect(canvas.style.cursor).toBe("grab");
		});

		it("opens the videos of its vertex when clicked, without selecting or panning", () => {
			const { canvas, controller, onOpenVideos, onSelect } = withIcon();
			const before = { ...controller.renderer.view };
			pointer(canvas, "pointerdown", 500, 400);
			pointer(canvas, "pointerup", 500, 400);
			expect(onOpenVideos).toHaveBeenCalledWith(
				controller.simulation.layout.vertexIds[1],
			);
			expect(onSelect).not.toHaveBeenCalled();
			expect(controller.renderer.view).toEqual(before);
		});

		it("does not open the videos when the press is dragged off", () => {
			const { canvas, controller, onOpenVideos } = withIcon();
			const before = { ...controller.renderer.view };
			pointer(canvas, "pointerdown", 500, 400);
			pointer(canvas, "pointermove", 560, 400);
			pointer(canvas, "pointerup", 560, 400);
			expect(onOpenVideos).not.toHaveBeenCalled();
			expect(controller.renderer.view).toEqual(before);
		});

		it("is not opened by a click that is not on it", () => {
			const { canvas, onOpenVideos } = withIcon();
			pointer(canvas, "pointerdown", 700, 100);
			pointer(canvas, "pointerup", 700, 100);
			expect(onOpenVideos).not.toHaveBeenCalled();
		});
	});
});

function frames(count: number) {
	for (let i = 0; i < count; i++) {
		vi.advanceTimersToNextFrame();
	}
}
