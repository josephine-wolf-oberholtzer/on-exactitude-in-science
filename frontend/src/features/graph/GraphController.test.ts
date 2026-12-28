/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	FakeResizeObserver,
	FakeWebGLRenderer,
	sizedContainer,
} from "../../test/fakeThree";
import { GraphController, type GraphLayer } from "./GraphController";
import {
	GraphSimulation,
	type SimulationEdge,
	type SimulationVertex,
} from "./simulation/GraphSimulation";

// The simulation inflates its WebAssembly with a Blob stream, which jsdom's Blob lacks
vi.hoisted(async () => {
	globalThis.Blob = (await import("node:buffer")).Blob as typeof Blob;
});

vi.mock("three", async (importOriginal) =>
	(await import("../../test/fakeThree")).fakeThree(await importOriginal()),
);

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

const vertices: SimulationVertex[] = [
	{ childCount: 2, distance: 0, id: "a1", name: "a1" },
	{ childCount: 0, distance: 1, id: "a2", name: "a2" },
	{ childCount: 0, distance: 1, id: "a3", name: "a3" },
];
const edges: SimulationEdge[] = [
	{ alias: false, key: "a1|a2|1|Member Of", source: "a1", target: "a2" },
	{ alias: false, key: "a1|a3|1|Member Of", source: "a1", target: "a3" },
];

const make = () =>
	new GraphController(sizedContainer(800, 600), new GraphSimulation());

const frames = (count: number) => {
	for (let i = 0; i < count; i++) {
		vi.advanceTimersToNextFrame();
	}
};

describe("GraphController", () => {
	it("gives its layers the layout, and then each tick", () => {
		const controller = make();
		const layer: GraphLayer = { setLayout: vi.fn(), update: vi.fn() };
		controller.addLayer(layer);
		controller.setGraph(vertices, edges);
		expect(layer.setLayout).toHaveBeenCalledTimes(1);
		expect(layer.setLayout).toHaveBeenCalledWith(
			controller.simulation.layout,
			expect.objectContaining({
				vertices: { entered: ["a1", "a2", "a3"], exited: [] },
			}),
		);
		expect(layer.update).not.toHaveBeenCalled();
		frames(3);
		expect(layer.update).toHaveBeenCalledTimes(3);
		expect(controller.simulation.tickCount).toBe(3);
		controller.dispose();
	});

	it("says where a vertex is drawn, in the page's pixels, and that there is no such vertex", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		expect(controller.vertexBox("a9")).toBeUndefined();
		const box = controller.vertexBox("a1");
		if (!box) throw new Error("a1 has no box");
		expect(box.width).toBeGreaterThan(0);
		expect(box.height).toBe(box.width);
		// Its center is where the view puts the vertex: the view's center is the
		// canvas's center
		const { height, view, width } = controller.renderer;
		const { vertices: positions } = controller.simulation.layout;
		const canvas = controller.renderer.canvas.getBoundingClientRect();
		expect(box.left + box.width / 2).toBeCloseTo(
			canvas.left + (positions[0] - view.x) * view.zoom + width / 2,
			6,
		);
		expect(box.top + box.height / 2).toBeCloseTo(
			canvas.top + (positions[1] - view.y) * view.zoom + height / 2,
			6,
		);
		controller.dispose();
	});

	it("tells a layer added late about the graph that is already there", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		const layer: GraphLayer = { setLayout: vi.fn() };
		controller.addLayer(layer);
		expect(layer.setLayout).toHaveBeenCalledTimes(1);
		controller.dispose();
	});

	it("tells its layers which edge is hovered, once, and forgets it when the graph changes", () => {
		const controller = make();
		const layer: GraphLayer = { setHoveredEdge: vi.fn() };
		controller.addLayer(layer);
		controller.setGraph(vertices, edges);
		controller.setHoveredEdge(1, 0.25);
		controller.setHoveredEdge(1, 0.25);
		expect(layer.setHoveredEdge).toHaveBeenCalledTimes(1);
		expect(layer.setHoveredEdge).toHaveBeenCalledWith(1, 0.25);
		// Moving along the same edge says so, as the name goes with the cursor
		controller.setHoveredEdge(1, 0.5);
		expect(layer.setHoveredEdge).toHaveBeenLastCalledWith(1, 0.5);
		expect(controller.hoveredEdge).toBe(1);
		controller.setGraph(vertices.slice(0, 2), edges.slice(0, 1));
		expect(controller.hoveredEdge).toBe(-1);
		controller.dispose();
	});

	describe("highlight", () => {
		it("tells its layers what is lit, as places in the layout, leaving out what is not there", () => {
			const controller = make();
			const layer: GraphLayer = { setHighlighted: vi.fn() };
			controller.addLayer(layer);
			controller.setGraph(vertices, edges);
			expect(layer.setHighlighted).toHaveBeenLastCalledWith([], []);
			controller.setHighlight(
				["a3", "a1", "zz"],
				["a1|a3|1|Member Of", "nope"],
			);
			expect(layer.setHighlighted).toHaveBeenLastCalledWith([2, 0], [1]);
			controller.setHighlight([], []);
			expect(layer.setHighlighted).toHaveBeenLastCalledWith([], []);
			controller.dispose();
		});

		it("keeps what is highlighted in a new graph, at its new places", () => {
			const controller = make();
			const layer: GraphLayer = { setHighlighted: vi.fn() };
			controller.addLayer(layer);
			controller.setGraph(vertices, edges);
			controller.setHighlight(["a3"], []);
			controller.setGraph(vertices.slice(1), []);
			expect(layer.setHighlighted).toHaveBeenLastCalledWith([1], []);
			controller.dispose();
		});

		it("tells a layer added late", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			controller.setHighlight(["a2"], []);
			const layer: GraphLayer = { setHighlighted: vi.fn() };
			controller.addLayer(layer);
			expect(layer.setHighlighted).toHaveBeenLastCalledWith([1], []);
			controller.dispose();
		});
	});

	describe("selection", () => {
		it("tells its layers what is selected, as places in the layout", () => {
			const controller = make();
			const layer: GraphLayer = { setSelected: vi.fn() };
			controller.addLayer(layer);
			controller.setGraph(vertices, edges);
			expect(layer.setSelected).toHaveBeenLastCalledWith(-1, -1);
			controller.setSelection({ id: "a2", kind: "vertex" });
			expect(layer.setSelected).toHaveBeenLastCalledWith(1, -1);
			controller.setSelection({ key: "a1|a3|1|Member Of", kind: "edge" });
			expect(layer.setSelected).toHaveBeenLastCalledWith(-1, 1);
			controller.setSelection(null);
			expect(layer.setSelected).toHaveBeenLastCalledWith(-1, -1);
			controller.dispose();
		});

		it("selects nothing that is not in the graph", () => {
			const controller = make();
			const layer: GraphLayer = { setSelected: vi.fn() };
			controller.addLayer(layer);
			controller.setGraph(vertices, edges);
			controller.setSelection({ id: "zz", kind: "vertex" });
			expect(layer.setSelected).toHaveBeenLastCalledWith(-1, -1);
			controller.setSelection({ key: "nope", kind: "edge" });
			expect(layer.setSelected).toHaveBeenLastCalledWith(-1, -1);
			controller.dispose();
		});

		it("keeps the selection in a new graph that has it, at its new place, and drops it from one that does not", () => {
			const controller = make();
			const layer: GraphLayer = { setSelected: vi.fn() };
			controller.addLayer(layer);
			controller.setGraph(vertices, edges);
			controller.setSelection({ id: "a3", kind: "vertex" });
			expect(layer.setSelected).toHaveBeenLastCalledWith(2, -1);
			controller.setGraph(vertices.slice(1), []);
			expect(layer.setSelected).toHaveBeenLastCalledWith(1, -1);
			controller.setGraph(vertices.slice(0, 2), edges.slice(0, 1));
			expect(layer.setSelected).toHaveBeenLastCalledWith(-1, -1);
			controller.dispose();
		});

		it("tells a layer added late, and asks for a frame", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			controller.setSelection({ id: "a2", kind: "vertex" });
			const layer: GraphLayer = { setLayout: vi.fn(), setSelected: vi.fn() };
			controller.addLayer(layer);
			expect(layer.setSelected).toHaveBeenLastCalledWith(1, -1);
			controller.dispose();
		});
	});

	it("stops asking for frames when everything has settled", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		// Enough for the simulation, and for the camera to catch up with it
		frames(900);
		expect(controller.simulation.settled).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
		controller.dispose();
	});

	it("frames the graph at once, and then follows it as it spreads", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		const first = controller.renderer.view;
		expect(first.zoom).toBeGreaterThan(0);
		frames(300);
		expect(controller.renderer.view).not.toEqual(first);
		controller.dispose();
	});

	it("leaves the camera alone when autoFit is off", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		controller.autoFit = false;
		const view = controller.renderer.view;
		frames(50);
		expect(controller.renderer.view).toBe(view);
		// Yet the simulation goes on
		expect(controller.simulation.tickCount).toBeGreaterThan(0);
		controller.dispose();
	});

	it("takes the camera back on a new graph", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		controller.autoFit = false;
		controller.setGraph(vertices.slice(0, 2), edges.slice(0, 1));
		expect(controller.autoFit).toBe(true);
		controller.dispose();
	});

	it("tells whoever is listening when the camera is let go of or taken back, and only then", () => {
		const controller = make();
		const changes: boolean[] = [];
		controller.onAutoFitChange = (autoFit) => changes.push(autoFit);
		controller.setGraph(vertices, edges);
		expect(changes).toEqual([]);
		controller.autoFit = false;
		controller.autoFit = false;
		controller.autoFit = true;
		controller.autoFit = true;
		expect(changes).toEqual([false, true]);
		controller.dispose();
	});

	it("eases the camera back to the whole graph on reset, and follows it again", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		frames(300);
		const fitted = controller.renderer.view;
		controller.autoFit = false;
		controller.renderer.setView({ x: 5000, y: -5000, zoom: 4 });
		frames(5);
		expect(controller.renderer.view).toEqual({ x: 5000, y: -5000, zoom: 4 });
		const ticks = controller.simulation.tickCount;

		controller.resetView();
		expect(controller.autoFit).toBe(true);
		frames(300);
		const view = controller.renderer.view;
		expect(view.zoom).toBeCloseTo(fitted.zoom, 1);
		expect(Math.abs(view.x - fitted.x)).toBeLessThan(5);
		expect(Math.abs(view.y - fitted.y)).toBeLessThan(5);
		// The graph itself is left as it was
		expect(controller.simulation.tickCount).toBeGreaterThanOrEqual(ticks);
		controller.dispose();
	});

	it("reframes when the container is resized", () => {
		const container = sizedContainer(800, 600);
		const controller = new GraphController(container, new GraphSimulation());
		controller.setGraph(vertices, edges);
		const before = controller.renderer.view.zoom;
		Object.defineProperty(container, "clientWidth", { value: 200 });
		Object.defineProperty(container, "clientHeight", { value: 150 });
		FakeResizeObserver.instances[0].callback();
		expect(controller.renderer.view.zoom).toBeLessThan(before);
		controller.dispose();
	});

	it("draws nothing for an empty graph, and does not throw", () => {
		const controller = make();
		controller.setGraph([], []);
		expect(() => frames(3)).not.toThrow();
		expect(controller.renderer.view).toEqual({ x: 0, y: 0, zoom: 1 });
		controller.dispose();
	});

	it("disposes its layers, simulation and renderer, and then ignores graphs", () => {
		const controller = make();
		const layer: GraphLayer = { dispose: vi.fn(), setLayout: vi.fn() };
		controller.addLayer(layer);
		controller.dispose();
		expect(layer.dispose).toHaveBeenCalledTimes(1);
		expect(FakeWebGLRenderer.instances[0].dispose).toHaveBeenCalled();
		controller.setGraph(vertices, edges);
		expect(layer.setLayout).not.toHaveBeenCalled();
		controller.dispose();
		expect(layer.dispose).toHaveBeenCalledTimes(1);
	});

	it("lets its layers prepare for each frame, with the camera and the size it is drawn at", () => {
		const controller = make();
		const layer: GraphLayer = { prepare: vi.fn() };
		controller.addLayer(layer);
		controller.setGraph(vertices, edges);
		frames(2);
		expect(layer.prepare).toHaveBeenCalledTimes(2);
		expect(layer.prepare).toHaveBeenLastCalledWith(
			controller.renderer.camera,
			800,
			600,
		);
		controller.dispose();
	});

	it("keeps asking for frames while a layer says it is still changing, and stops when it is not", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		frames(900);
		expect(vi.getTimerCount()).toBe(0);
		const prepare = vi
			.fn()
			.mockReturnValueOnce(true)
			.mockReturnValueOnce(true)
			.mockReturnValue(false);
		controller.addLayer({ prepare });
		// Adding the layer asked for a frame; it is a quiet graph, which is why it is the layer's doing
		frames(10);
		expect(prepare).toHaveBeenCalledTimes(3);
		expect(vi.getTimerCount()).toBe(0);
		controller.dispose();
	});

	it("tells its layers which vertex is hovered, once", () => {
		const controller = make();
		const layer: GraphLayer = { setHovered: vi.fn(), setLayout: vi.fn() };
		controller.addLayer(layer);
		controller.setGraph(vertices, edges);
		controller.setHovered(2);
		controller.setHovered(2);
		expect(controller.hovered).toBe(2);
		expect(layer.setHovered).toHaveBeenCalledTimes(1);
		expect(layer.setHovered).toHaveBeenCalledWith(2);
		controller.setHovered(-1);
		expect(layer.setHovered).toHaveBeenCalledTimes(2);
		controller.dispose();
	});

	it("forgets what was hovered when the graph changes", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		controller.setHovered(1);
		controller.setGraph(vertices.slice(0, 2), edges.slice(0, 1));
		expect(controller.hovered).toBe(-1);
		controller.dispose();
	});

	it("holds a dragged vertex and keeps the simulation moving, until it is let go", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		frames(900);
		expect(controller.simulation.settled).toBe(true);
		controller.dragVertex("a2", 300, -200);
		expect(controller.simulation.settled).toBe(false);
		frames(5);
		const i = controller.simulation.layout.vertexIndex.get("a2") as number;
		expect(controller.simulation.layout.vertices[2 * i]).toBe(300);
		expect(controller.simulation.layout.vertices[2 * i + 1]).toBe(-200);
		controller.releaseVertex("a2");
		frames(30);
		expect(controller.simulation.layout.vertices[2 * i]).not.toBe(300);
		controller.dispose();
	});

	describe("pinning the selected vertex", () => {
		const position = (controller: GraphController, id: string) => {
			const { vertexIndex, vertices } = controller.simulation.layout;
			const i = vertexIndex.get(id) as number;
			return [vertices[2 * i], vertices[2 * i + 1]];
		};

		it("does not hold a vertex selected with pinned false, and pins it once selected again", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a2", kind: "vertex", pinned: false });
			expect(controller.simulation.pinnedAt("a2")).toBeUndefined();
			controller.setSelection({ id: "a2", kind: "vertex" });
			expect(controller.simulation.pinnedAt("a2")).toBeDefined();
			controller.dispose();
		});

		it("holds it where it is while the rest moves, until it is unselected", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a2", kind: "vertex" });
			const where = position(controller, "a2");
			controller.simulation.reheat(1);
			frames(60);
			expect(position(controller, "a2")).toEqual(where);
			controller.setSelection(null);
			controller.simulation.reheat(1);
			frames(60);
			expect(position(controller, "a2")).not.toEqual(where);
			controller.dispose();
		});

		it("wakes a settled simulation when the vertex is freed, and not before", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(900);
			expect(controller.simulation.settled).toBe(true);
			controller.setSelection({ id: "a2", kind: "vertex" });
			expect(controller.simulation.settled).toBe(true);
			controller.setSelection(null);
			expect(controller.simulation.settled).toBe(false);
			controller.dispose();
		});

		it("does not touch a simulation that is moving when the vertex is freed", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(900);
			controller.setSelection({ id: "a2", kind: "vertex" });
			controller.simulation.reheat(0.9);
			controller.setSelection(null);
			expect(controller.simulation.alpha).toBe(0.9);
			controller.dispose();
		});

		it("keeps it where it was dragged and dropped", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a2", kind: "vertex" });
			controller.dragVertex("a2", 300, -200);
			controller.releaseVertex("a2");
			controller.simulation.reheat(1);
			frames(60);
			expect(position(controller, "a2")).toEqual([300, -200]);
			controller.dispose();
		});

		it("frees the one before when another is selected, and not for an edge", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a2", kind: "vertex" });
			const where = position(controller, "a2");
			controller.setSelection({ id: "a1", kind: "vertex" });
			controller.simulation.reheat(1);
			frames(60);
			expect(position(controller, "a2")).not.toEqual(where);
			const held = position(controller, "a1");
			controller.setSelection({ key: "a1|a2|1|x", kind: "edge" });
			controller.simulation.reheat(1);
			frames(60);
			expect(position(controller, "a1")).not.toEqual(held);
			controller.dispose();
		});

		it("pins a vertex being dragged where it is held, not where the layout last had it", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.dragVertex("a2", 300, -200);
			controller.setSelection({ id: "a2", kind: "vertex" });
			expect(controller.simulation.pinnedAt("a2")).toEqual({ x: 300, y: -200 });
			controller.dispose();
		});

		it("lets a drag of another vertex take over the selection and the pin", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a1", kind: "vertex" });
			expect(controller.simulation.pinnedAt("a1")).toBeDefined();
			controller.dragVertex("a2", 300, -200);
			controller.setSelection({ id: "a2", kind: "vertex" });
			controller.releaseVertex("a2");
			expect(controller.simulation.pinnedAt("a1")).toBeUndefined();
			expect(controller.simulation.pinnedAt("a2")).toEqual({ x: 300, y: -200 });
			controller.dispose();
		});

		it("lets a dragged vertex that is not selected settle on release", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a1", kind: "vertex" });
			controller.dragVertex("a2", 300, -200);
			controller.releaseVertex("a2");
			frames(60);
			expect(position(controller, "a2")).not.toEqual([300, -200]);
			controller.dispose();
		});

		it("stays pinned through a new graph that still has it", () => {
			const controller = make();
			controller.setGraph(vertices, edges);
			frames(5);
			controller.setSelection({ id: "a2", kind: "vertex" });
			const where = position(controller, "a2");
			controller.setGraph(vertices.slice(0, 3), edges.slice(0, 2));
			frames(60);
			expect(position(controller, "a2")).toEqual(where);
			controller.dispose();
		});
	});

	it("does not wake the simulation to drag what is not a vertex", () => {
		const controller = make();
		controller.setGraph(vertices, edges);
		frames(900);
		controller.dragVertex("nope", 0, 0);
		expect(controller.simulation.settled).toBe(true);
		controller.dispose();
	});

	it("runs what was to be done on dispose, once", () => {
		const controller = make();
		const callback = vi.fn();
		controller.onDispose(callback);
		controller.dispose();
		controller.dispose();
		expect(callback).toHaveBeenCalledTimes(1);
	});

	it("lets a layer go", () => {
		const controller = make();
		const layer: GraphLayer = { setLayout: vi.fn() };
		controller.addLayer(layer)();
		controller.setGraph(vertices, edges);
		expect(layer.setLayout).not.toHaveBeenCalled();
		controller.dispose();
	});
});
