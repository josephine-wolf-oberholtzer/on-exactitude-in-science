import { type InstancedBufferAttribute, Scene } from "three";
import { describe, expect, it } from "vitest";
import type { Layout } from "../simulation/GraphSimulation";
import { spectral } from "./colors";
import { ACTIVE_OPACITY, DIM_OPACITY, EdgeLayer, SEGMENTS } from "./EdgeLayer";
import { SELECTED_OPACITY } from "./settings";

// a1 -> a2 bends toward (5, 9); a2 -> a3 is an alias, which has a control point (30, -40) but is straight
const layout = (): Layout => ({
	childCounts: Uint32Array.of(0, 0, 0),
	controls: Float32Array.of(5, 9, 30, -40),
	distances: Float32Array.of(0, 1, 2),
	edges: [
		{
			alias: false,
			control: 0,
			key: "a1|a2|1|Member Of",
			source: 0,
			target: 1,
		},
		{ alias: true, control: 1, key: "a2|a3|0|Alias Of", source: 1, target: 2 },
	],
	names: ["A", "B", "C"],
	radii: Float32Array.of(1, 1, 1),
	rudders: new Float32Array(6),
	hasMore: new Uint8Array(3),
	hasVideos: new Uint8Array(3),
	shapes: new Uint8Array(3),
	vertexIds: ["a1", "a2", "a3"],
	vertexIndex: new Map([
		["a1", 0],
		["a2", 1],
		["a3", 2],
	]),
	vertices: Float32Array.of(0, 0, 10, 0, 10, 20),
});

const attribute = (layer: EdgeLayer, name: string) =>
	layer.mesh.geometry.getAttribute(name) as InstancedBufferAttribute;

describe("EdgeLayer", () => {
	it("adds its mesh to the scene, and takes it away", () => {
		const scene = new Scene();
		const layer = new EdgeLayer(scene);
		expect(scene.children).toContain(layer.mesh);
		layer.dispose();
		expect(scene.children).not.toContain(layer.mesh);
	});

	it("draws nothing before there is a layout", () => {
		const layer = new EdgeLayer(new Scene());
		expect(layer.count).toBe(0);
		expect(() => layer.update(layout())).not.toThrow();
		layer.dispose();
	});

	it("shares one strip of segments between every edge", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const geometry = layer.mesh.geometry;
		expect(geometry.getAttribute("position").count).toBe(2 * (SEGMENTS + 1));
		expect(geometry.index?.count).toBe(6 * SEGMENTS);
		// Along the curve from 0 to 1, on either side of it
		const positions = geometry.getAttribute("position").array;
		expect(Array.from(positions.slice(0, 6))).toEqual([0, -1, 0, 0, 1, 0]);
		expect(Array.from(positions.slice(-6))).toEqual([1, -1, 0, 1, 1, 0]);
		layer.dispose();
	});

	it("draws an instance for each edge, with the points at its ends", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		expect(layer.count).toBe(2);
		expect(Array.from(attribute(layer, "instanceEnds").array)).toEqual([
			0, 0, 10, 0, 10, 0, 10, 20,
		]);
		layer.dispose();
	});

	it("bends toward the control point, and an alias goes straight", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		// The alias has its control point halfway between its ends
		expect(Array.from(attribute(layer, "instanceControl").array)).toEqual([
			5, 9, 10, 10,
		]);
		layer.dispose();
	});

	it("keeps an alias straight, wherever its control point goes", () => {
		const layer = new EdgeLayer(new Scene());
		const next = layout();
		layer.setLayout(next);
		next.controls[2] = 500;
		next.controls[3] = 500;
		layer.update(next);
		expect(
			Array.from(attribute(layer, "instanceControl").array.slice(2, 4)),
		).toEqual([10, 10]);
		layer.dispose();
	});

	it("fades from the color at one end to that at the other", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const near = (actual: ArrayLike<number>, expected: number[]) => {
			for (let i = 0; i < 3; i++) {
				expect(actual[i]).toBeCloseTo(expected[i], 5);
			}
		};
		const a = attribute(layer, "instanceColorA").array;
		const b = attribute(layer, "instanceColorB").array;
		// Distances 0, 1, 2 are at 0, 0.5 and 1 on the ramp
		near(a.slice(0, 3), spectral(0).toArray());
		near(b.slice(0, 3), spectral(0.5).toArray());
		near(a.slice(3, 6), spectral(0.5).toArray());
		near(b.slice(3, 6), spectral(1).toArray());
		layer.dispose();
	});

	it("follows the vertices and control points as they move", () => {
		const layer = new EdgeLayer(new Scene());
		const next = layout();
		layer.setLayout(next);
		const ends = attribute(layer, "instanceEnds");
		const controls = attribute(layer, "instanceControl");
		const version = ends.version;
		next.vertices[0] = -4;
		next.vertices[1] = -6;
		next.controls[0] = 50;
		layer.update(next);
		expect(ends.version).toBe(version + 1);
		expect(Array.from(ends.array.slice(0, 2))).toEqual([-4, -6]);
		expect(controls.array[0]).toBe(50);
		// The straight edge is still halfway between its ends
		next.vertices[2] = 30;
		layer.update(next);
		expect(controls.array[2]).toBe(20);
		layer.dispose();
	});

	it("makes solid the edges of the hovered vertex, and leaves the rest dim", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const active = attribute(layer, "instanceActive");
		expect(Array.from(active.array)).toEqual([0, 0]);
		// a2 is on both edges, a1 on the first only
		layer.setHovered(1);
		expect(Array.from(active.array)).toEqual([1, 1]);
		layer.setHovered(0);
		expect(Array.from(active.array)).toEqual([1, 0]);
		layer.setHovered(-1);
		expect(Array.from(active.array)).toEqual([0, 0]);
		layer.dispose();
	});

	it("makes solid a hovered edge, with or without a hovered vertex", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const active = attribute(layer, "instanceActive");
		layer.setHoveredEdge(1);
		expect(Array.from(active.array)).toEqual([0, 1]);
		// a1 is on the first edge only
		layer.setHovered(0);
		expect(Array.from(active.array)).toEqual([1, 1]);
		layer.setHoveredEdge(-1);
		expect(Array.from(active.array)).toEqual([1, 0]);
		layer.setHovered(-1);
		expect(Array.from(active.array)).toEqual([0, 0]);
		layer.dispose();
	});

	it("has no hovered edge in a new layout, and hovers one before any layout without failing", () => {
		const layer = new EdgeLayer(new Scene());
		expect(() => layer.setHoveredEdge(0)).not.toThrow();
		layer.setLayout(layout());
		layer.setHoveredEdge(1);
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceActive").array)).toEqual([
			0, 0,
		]);
		// And a vertex hovered afterwards brings nothing back of it
		layer.setHovered(-1);
		expect(Array.from(attribute(layer, "instanceActive").array)).toEqual([
			0, 0,
		]);
		layer.dispose();
	});

	it("makes solid every highlighted edge, along with the hovered, and replaces them", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const active = attribute(layer, "instanceActive");
		layer.setHighlighted([], [1]);
		expect(Array.from(active.array)).toEqual([0, 1]);
		layer.setHoveredEdge(0);
		expect(Array.from(active.array)).toEqual([1, 1]);
		layer.setHoveredEdge(-1);
		layer.setHighlighted([], [0]);
		expect(Array.from(active.array)).toEqual([1, 0]);
		layer.setHighlighted([], []);
		expect(Array.from(active.array)).toEqual([0, 0]);
		layer.dispose();
	});

	it("highlights before any layout without failing, and nothing in a new one", () => {
		const layer = new EdgeLayer(new Scene());
		expect(() => layer.setHighlighted([], [0])).not.toThrow();
		layer.setLayout(layout());
		layer.setHighlighted([], [0, 1]);
		layer.setLayout(layout());
		layer.setHovered(-1);
		expect(Array.from(attribute(layer, "instanceActive").array)).toEqual([
			0, 0,
		]);
		layer.dispose();
	});

	it("marks a selected edge, or the edges of a selected vertex, and replaces them", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const selected = attribute(layer, "instanceSelected");
		expect(Array.from(selected.array)).toEqual([0, 0]);
		const version = selected.version;
		layer.setSelected(-1, 1);
		expect(Array.from(selected.array)).toEqual([0, 1]);
		expect(selected.version).toBe(version + 1);
		// a1 is on the first edge only; a2 on both
		layer.setSelected(0, -1);
		expect(Array.from(selected.array)).toEqual([1, 0]);
		layer.setSelected(1, -1);
		expect(Array.from(selected.array)).toEqual([1, 1]);
		layer.setSelected(-1, -1);
		expect(Array.from(selected.array)).toEqual([0, 0]);
		layer.dispose();
	});

	it("keeps what is selected apart from what is hovered", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		layer.setSelected(-1, 0);
		layer.setHovered(2);
		layer.setHovered(-1);
		expect(Array.from(attribute(layer, "instanceSelected").array)).toEqual([
			1, 0,
		]);
		expect(Array.from(attribute(layer, "instanceActive").array)).toEqual([
			0, 0,
		]);
		layer.dispose();
	});

	it("selects before any layout without failing, and nothing in a new one", () => {
		const layer = new EdgeLayer(new Scene());
		expect(() => layer.setSelected(0, 0)).not.toThrow();
		layer.setLayout(layout());
		layer.setSelected(-1, 0);
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceSelected").array)).toEqual([
			0, 0,
		]);
		layer.dispose();
	});

	it("draws a selection less than solid, and more than dim", () => {
		expect(SELECTED_OPACITY).toBeLessThan(ACTIVE_OPACITY);
		expect(SELECTED_OPACITY).toBeGreaterThan(DIM_OPACITY);
	});

	it("has nothing solid in a new layout", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		layer.setHovered(0);
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceActive").array)).toEqual([
			0, 0,
		]);
		layer.dispose();
	});

	it("hovers before any layout without failing", () => {
		const layer = new EdgeLayer(new Scene());
		expect(() => layer.setHovered(0)).not.toThrow();
		layer.dispose();
	});

	it("replaces the geometry for a new layout, and frees the old", () => {
		const layer = new EdgeLayer(new Scene());
		layer.setLayout(layout());
		const first = layer.mesh.geometry;
		let disposed = false;
		first.addEventListener("dispose", () => {
			disposed = true;
		});
		layer.setLayout({ ...layout(), edges: [] });
		expect(disposed).toBe(true);
		expect(layer.count).toBe(0);
		layer.dispose();
	});
});
