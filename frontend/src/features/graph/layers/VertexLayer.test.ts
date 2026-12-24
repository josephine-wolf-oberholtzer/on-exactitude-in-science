import { type InstancedBufferAttribute, Scene } from "three";
import { describe, expect, it } from "vitest";
import type { Layout } from "../simulation/GraphSimulation";
import {
	SHAPE_CIRCLE,
	SHAPE_HOLLOW_CIRCLE,
	SHAPE_SQUARE,
	SHAPE_STAR,
	SHAPE_TRIANGLE,
} from "../simulation/shapes";
import { spectral } from "./colors";
import { RENDER_ORDER as EDGE_RENDER_ORDER } from "./EdgeLayer";
import { RENDER_ORDER as LABEL_RENDER_ORDER } from "./LabelLayer";
import {
	BORDER_PIXELS,
	displayRadius,
	labelReach,
	MIN_CORE_PIXELS,
	RING_MIN_PIXELS,
	ringBounds,
	SQUARE_SCALE,
	STAR_SCALE,
	TRACK_MIN_PIXELS,
	TRACK_RADIUS,
	TRIANGLE_SCALE,
	VertexLayer,
} from "./VertexLayer";

const layout = (): Layout => ({
	childCounts: Uint32Array.of(8, 0, 3),
	controls: new Float32Array(0),
	distances: Float32Array.of(0, 1, 2),
	edges: [],
	names: ["A", "B", "C"],
	radii: Float32Array.of(3, 1, 2),
	rudders: new Float32Array(6),
	hasMore: Uint8Array.of(0, 1, 0),
	hasVideos: Uint8Array.of(0, 0, 0),
	shapes: Uint8Array.of(0, 1, 2),
	vertexIds: ["a1", "a2", "a3"],
	vertexIndex: new Map([
		["a1", 0],
		["a2", 1],
		["a3", 2],
	]),
	vertices: Float32Array.of(0, 0, 10, 20, -5, 5),
});

const attribute = (layer: VertexLayer, name: string) =>
	layer.mesh.geometry.getAttribute(name) as InstancedBufferAttribute;

const expectColor = (actual: ArrayLike<number>, expected: number[]) => {
	for (let i = 0; i < 3; i++) {
		expect(actual[i]).toBeCloseTo(expected[i], 5);
	}
};

describe("VertexLayer", () => {
	it("adds its mesh to the scene, and takes it away", () => {
		const scene = new Scene();
		const layer = new VertexLayer(scene);
		expect(scene.children).toContain(layer.mesh);
		expect(scene.children).toContain(layer.top);
		layer.dispose();
		expect(scene.children).not.toContain(layer.mesh);
		expect(scene.children).not.toContain(layer.top);
	});

	it("draws nothing before there is a layout", () => {
		const layer = new VertexLayer(new Scene());
		expect(layer.count).toBe(0);
		layer.dispose();
	});

	it("draws an instance for each vertex", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		expect(layer.count).toBe(3);
		expect(Array.from(attribute(layer, "instanceRadius").array)).toEqual([
			3, 1, 2,
		]);
		layer.dispose();
	});

	it("rings only the vertices that have children", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceRing").array)).toEqual([
			1, 0, 1,
		]);
		layer.dispose();
	});

	it("colors by distance from the center, along the ramp", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		const colors = attribute(layer, "instanceColor").array;
		expectColor(colors.slice(0, 3), spectral(0).toArray());
		expectColor(colors.slice(3, 6), spectral(0.5).toArray());
		expectColor(colors.slice(6, 9), spectral(1).toArray());
		layer.dispose();
	});

	it("reads positions straight from the layout, and flags them for upload on update", () => {
		const layer = new VertexLayer(new Scene());
		const next = layout();
		layer.setLayout(next);
		const centers = attribute(layer, "instanceCenter");
		expect(centers.array).toBe(next.vertices);
		const version = centers.version;
		next.vertices[0] = 99;
		layer.update();
		expect(centers.version).toBe(version + 1);
		expect(centers.array[0]).toBe(99);
		layer.dispose();
	});

	it("draws a second copy of the haloed vertices over the first, but under the labels", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		expect(layer.top.geometry).toBe(layer.mesh.geometry);
		expect(layer.shadow.geometry).toBe(layer.mesh.geometry);
		// The shadows go after the edges and before the vertices
		expect(layer.shadow.renderOrder).toBeLessThan(layer.mesh.renderOrder);
		expect(layer.shadow.renderOrder).toBeGreaterThan(EDGE_RENDER_ORDER);
		expect(layer.top.renderOrder).toBeGreaterThan(layer.mesh.renderOrder);
		expect(layer.top.renderOrder).toBeLessThan(LABEL_RENDER_ORDER);
		expect(layer.top.material.defines).toHaveProperty("ACTIVE_ONLY");
		expect(layer.mesh.material.defines).not.toHaveProperty("ACTIVE_ONLY");
		layer.setLayout({ ...layout(), vertexIds: ["a1"] });
		expect(layer.top.geometry).toBe(layer.mesh.geometry);
		layer.dispose();
	});

	it("replaces the geometry for a new layout, and frees the old", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		const first = layer.mesh.geometry;
		let disposed = false;
		first.addEventListener("dispose", () => {
			disposed = true;
		});
		layer.setLayout({ ...layout(), vertexIds: ["a1"] });
		expect(layer.mesh.geometry).not.toBe(first);
		expect(disposed).toBe(true);
		layer.dispose();
	});

	it("puts a halo on every highlighted vertex, replacing the last, apart from hover and selection", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		const highlight = attribute(layer, "instanceHighlight");
		expect(Array.from(highlight.array)).toEqual([0, 0, 0]);
		const version = highlight.version;
		layer.setHighlighted([0, 2]);
		expect(Array.from(highlight.array)).toEqual([1, 0, 1]);
		expect(highlight.version).toBe(version + 1);
		layer.setHovered(1);
		layer.setSelected(1);
		expect(Array.from(highlight.array)).toEqual([1, 0, 1]);
		layer.setHighlighted([1, 99, -1]);
		expect(Array.from(highlight.array)).toEqual([0, 1, 0]);
		layer.setHighlighted([]);
		expect(Array.from(highlight.array)).toEqual([0, 0, 0]);
		layer.dispose();
	});

	it("highlights before any layout without failing, and nothing in a new one", () => {
		const layer = new VertexLayer(new Scene());
		expect(() => layer.setHighlighted([0])).not.toThrow();
		layer.setLayout(layout());
		layer.setHighlighted([1]);
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceHighlight").array)).toEqual([
			0, 0, 0,
		]);
		layer.dispose();
	});

	it("puts a lasting halo on the selected vertex, one at a time, apart from hover", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		const selected = attribute(layer, "instanceSelected");
		expect(Array.from(selected.array)).toEqual([0, 0, 0]);
		const version = selected.version;
		layer.setSelected(1);
		expect(Array.from(selected.array)).toEqual([0, 1, 0]);
		expect(selected.version).toBe(version + 1);
		layer.setHovered(2);
		layer.setHovered(-1);
		expect(Array.from(selected.array)).toEqual([0, 1, 0]);
		layer.setSelected(2);
		expect(Array.from(selected.array)).toEqual([0, 0, 1]);
		layer.setSelected(-1);
		expect(Array.from(selected.array)).toEqual([0, 0, 0]);
		layer.setSelected(99);
		expect(Array.from(selected.array)).toEqual([0, 0, 0]);
		layer.dispose();
	});

	it("selects before any layout without failing, and nothing in a new one", () => {
		const layer = new VertexLayer(new Scene());
		expect(() => layer.setSelected(0)).not.toThrow();
		layer.setLayout(layout());
		layer.setSelected(1);
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceSelected").array)).toEqual([
			0, 0, 0,
		]);
		layer.dispose();
	});

	it("gives the shader each vertex's shape, and where its rudder is", () => {
		const layer = new VertexLayer(new Scene());
		const places = layout();
		layer.setLayout(places);
		expect(Array.from(attribute(layer, "instanceShape").array)).toEqual([
			0, 1, 2,
		]);
		const rudder = attribute(layer, "instanceRudder");
		// The simulation's own buffer, rewritten by every tick
		expect(rudder.array).toBe(places.rudders);
		const version = rudder.version;
		layer.update();
		expect(rudder.version).toBe(version + 1);
		layer.dispose();
	});

	it("draws a square and a triangle as far out as their corners, and a track at a fixed small size", () => {
		const square = displayRadius(1, false, 0, SHAPE_SQUARE);
		const triangle = displayRadius(1, false, 0, SHAPE_TRIANGLE);
		const circle = displayRadius(1, false, 0, SHAPE_CIRCLE);
		// A star's points reach STAR_SCALE times a circle's radius
		expect(displayRadius(1, false, 0, SHAPE_STAR)).toBeCloseTo(
			circle * STAR_SCALE,
			6,
		);
		expect(square).toBeCloseTo(circle * SQUARE_SCALE * Math.SQRT2, 5);
		expect(triangle).toBeCloseTo(circle * TRIANGLE_SCALE * 1.1547, 3);
		expect(square).toBeGreaterThan(circle);
		// Whatever the vertex's radius, which is of its children, and up close
		expect(displayRadius(50, false, 0, SHAPE_HOLLOW_CIRCLE)).toBe(TRACK_RADIUS);
		// Far out, it is a few pixels across
		expect(displayRadius(1, false, 2, SHAPE_HOLLOW_CIRCLE)).toBe(
			TRACK_MIN_PIXELS * 2 + BORDER_PIXELS * 2,
		);
		// A ring is the shape larger, so it reaches the ring's radius, and a corner more
		expect(displayRadius(5, true, 0, SHAPE_SQUARE)).toBeCloseTo(
			5 * SQUARE_SCALE * Math.SQRT2,
			5,
		);
	});

	it("puts a halo on one vertex at a time", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		const hover = attribute(layer, "instanceHover");
		expect(Array.from(hover.array)).toEqual([0, 0, 0]);
		const version = hover.version;
		layer.setHovered(1);
		expect(Array.from(hover.array)).toEqual([0, 1, 0]);
		expect(hover.version).toBe(version + 1);
		layer.setHovered(2);
		expect(Array.from(hover.array)).toEqual([0, 0, 1]);
		layer.setHovered(-1);
		expect(Array.from(hover.array)).toEqual([0, 0, 0]);
		// Out of range is none
		layer.setHovered(9);
		expect(Array.from(hover.array)).toEqual([0, 0, 0]);
		layer.dispose();
	});

	describe("with edges", () => {
		const withEdges = (): Layout => ({
			...layout(),
			edges: [
				{ alias: false, control: 0, key: "a1|a2", source: 0, target: 1 },
				{ alias: false, control: 1, key: "a2|a3", source: 1, target: 2 },
			],
		});

		it("puts a halo on both ends of a hovered edge, with a hovered vertex's", () => {
			const layer = new VertexLayer(new Scene());
			layer.setLayout(withEdges());
			const hover = attribute(layer, "instanceHover");
			layer.setHoveredEdge(1);
			expect(Array.from(hover.array)).toEqual([0, 1, 1]);
			layer.setHovered(0);
			expect(Array.from(hover.array)).toEqual([1, 1, 1]);
			layer.setHovered(-1);
			expect(Array.from(hover.array)).toEqual([0, 1, 1]);
			layer.setHoveredEdge(0);
			expect(Array.from(hover.array)).toEqual([1, 1, 0]);
			layer.setHoveredEdge(-1);
			expect(Array.from(hover.array)).toEqual([0, 0, 0]);
			layer.setHoveredEdge(9);
			expect(Array.from(hover.array)).toEqual([0, 0, 0]);
			layer.dispose();
		});

		it("puts a lasting halo on both ends of a selected edge", () => {
			const layer = new VertexLayer(new Scene());
			layer.setLayout(withEdges());
			const selected = attribute(layer, "instanceSelected");
			const version = selected.version;
			layer.setSelected(-1, 0);
			expect(Array.from(selected.array)).toEqual([1, 1, 0]);
			expect(selected.version).toBe(version + 1);
			layer.setSelected(2, -1);
			expect(Array.from(selected.array)).toEqual([0, 0, 1]);
			layer.setSelected(-1, -1);
			expect(Array.from(selected.array)).toEqual([0, 0, 0]);
			layer.dispose();
		});

		it("leaves the halos of the edge to a new layout", () => {
			const layer = new VertexLayer(new Scene());
			layer.setLayout(withEdges());
			layer.setHoveredEdge(0);
			layer.setLayout(withEdges());
			expect(Array.from(attribute(layer, "instanceHover").array)).toEqual([
				0, 0, 0,
			]);
			layer.setHoveredEdge(1);
			expect(Array.from(attribute(layer, "instanceHover").array)).toEqual([
				0, 1, 1,
			]);
			layer.dispose();
		});

		it("takes an edge before any layout without failing", () => {
			const layer = new VertexLayer(new Scene());
			expect(() => layer.setHoveredEdge(0)).not.toThrow();
			expect(() => layer.setSelected(-1, 0)).not.toThrow();
			layer.dispose();
		});
	});

	it("has no halo for a new layout", () => {
		const layer = new VertexLayer(new Scene());
		layer.setLayout(layout());
		layer.setHovered(0);
		layer.setLayout(layout());
		expect(Array.from(attribute(layer, "instanceHover").array)).toEqual([
			0, 0, 0,
		]);
		layer.dispose();
	});

	it("hovers before any layout without failing", () => {
		const layer = new VertexLayer(new Scene());
		expect(() => layer.setHovered(0)).not.toThrow();
		layer.dispose();
	});

	it("updates before any layout without failing", () => {
		const layer = new VertexLayer(new Scene());
		expect(() => layer.update()).not.toThrow();
		layer.dispose();
	});
});

describe("ringBounds", () => {
	// The radius of a vertex with this many children
	const radius = (children: number) => Math.sqrt(children + 1);
	const width = (children: number, shape: number, pixel: number) => {
		const core = Math.max(0.75, MIN_CORE_PIXELS * 0.5 * pixel);
		const { inner, outer } = ringBounds(radius(children), core, shape, pixel);
		return outer - inner;
	};

	it("is as wide as the radius of the vertex goes past where it starts, close up", () => {
		const { inner, outer } = ringBounds(radius(24), 0.75, SHAPE_CIRCLE, 0.001);
		expect(inner).toBeCloseTo(1.25, 6);
		expect(outer).toBeCloseTo(5, 2);
	});

	it("keeps a star's ring a circle past its points, as wide as a circle's", () => {
		// Close up, the ring starts where a circle's does, which is out past the points
		const star = ringBounds(radius(24), 0.75, SHAPE_STAR, 0.001);
		const circle = ringBounds(radius(24), 0.75, SHAPE_CIRCLE, 0.001);
		expect(star.inner).toBeCloseTo(circle.inner, 6);
		expect(star.outer).toBeCloseTo(circle.outer, 6);
		expect(star.inner).toBeGreaterThan(0.75 * STAR_SCALE);
		// Far out, it starts past the points and the border
		const far = ringBounds(radius(1), 1, SHAPE_STAR, 10);
		expect(far.inner).toBeCloseTo(STAR_SCALE + BORDER_PIXELS * 10, 6);
		expect(far.outer - far.inner).toBeCloseTo(RING_MIN_PIXELS * 10, 6);
	});

	it("is at least 2 pixels wide with one child, however far out", () => {
		for (const pixel of [0.001, 0.05, 0.2, 1, 10]) {
			expect(width(1, SHAPE_CIRCLE, pixel) / pixel).toBeGreaterThanOrEqual(
				RING_MIN_PIXELS - 1e-9,
			);
		}
		// Far out it is exactly that, and close up the child count's own width
		expect(width(1, SHAPE_CIRCLE, 10) / 10).toBeCloseTo(2, 6);
		expect(width(1, SHAPE_CIRCLE, 0.001)).toBeCloseTo(Math.SQRT2 - 1.25, 6);
	});

	it("is wider with more children, at every zoom", () => {
		for (const pixel of [0.001, 0.2, 1, 10]) {
			for (const shape of [SHAPE_CIRCLE, SHAPE_SQUARE, SHAPE_TRIANGLE]) {
				const widths = [1, 2, 3, 10, 100].map((n) => width(n, shape, pixel));
				for (let i = 1; i < widths.length; i++) {
					expect(widths[i]).toBeGreaterThan(widths[i - 1]);
				}
			}
		}
	});

	it("is 2 pixels wide with one child for a square and a triangle too, measured across a side", () => {
		// A triangle's size is its half-side, which is the distance across a side times root 3
		expect(width(1, SHAPE_SQUARE, 10) / 10).toBeCloseTo(2, 6);
		expect(width(1, SHAPE_TRIANGLE, 10) / 10 / Math.sqrt(3)).toBeCloseTo(2, 6);
	});

	it("starts past the core's border, when the core is large", () => {
		const { inner } = ringBounds(radius(1), 10, SHAPE_CIRCLE, 10);
		expect(inner).toBeCloseTo(10 + BORDER_PIXELS * 10, 6);
	});
});

describe("displayRadius", () => {
	it("is the core for a vertex with no ring, and the vertex's radius with one", () => {
		// The core, and the border outside it
		expect(displayRadius(5, false, 0.01)).toBeCloseTo(
			0.75 + BORDER_PIXELS * 0.01,
			6,
		);
		// The ring is out past the border
		expect(displayRadius(5, true, 0.01)).toBe(5);
	});

	it("never goes inside the start of the ring", () => {
		expect(displayRadius(1, true, 0.01)).toBe(1.25);
	});

	it("is at least a pixel, when far out", () => {
		expect(displayRadius(1, false, 10)).toBe(10 + BORDER_PIXELS * 10);
		// With a ring it is the ring that reaches out: past the core and its border,
		// and then a ring that is at least 2 pixels wide
		const ring = ringBounds(1, 10, SHAPE_CIRCLE, 10);
		expect(ring.inner).toBe(10 + BORDER_PIXELS * 10);
		expect(displayRadius(1, true, 10)).toBe(ring.outer);
	});
});

describe("labelReach", () => {
	it("is the circle's radius, for the shapes that are round", () => {
		for (const shape of [SHAPE_CIRCLE, SHAPE_STAR, SHAPE_HOLLOW_CIRCLE]) {
			for (const ring of [false, true]) {
				expect(labelReach(2, ring, 0.1, shape, 0.7)).toBeCloseTo(
					displayRadius(2, ring, 0.1, shape),
					9,
				);
			}
		}
	});

	it("goes to a square's flat side, and not to its corner, where the label runs along an axis", () => {
		const flat = labelReach(1, false, 0, SHAPE_SQUARE);
		expect(flat).toBeCloseTo(0.75 * SQUARE_SCALE, 9);
		// The corner is as far as displayRadius says
		expect(labelReach(1, false, 0, SHAPE_SQUARE, Math.PI / 4)).toBeCloseTo(
			displayRadius(1, false, 0, SHAPE_SQUARE),
			9,
		);
		expect(flat).toBeLessThan(displayRadius(1, false, 0, SHAPE_SQUARE));
	});

	it("goes to a square's ring, which is a larger square, not to its corner", () => {
		const radius = Math.sqrt(26);
		const { outer } = ringBounds(radius, 0.75, SHAPE_SQUARE, 0);
		expect(labelReach(radius, true, 0, SHAPE_SQUARE)).toBeCloseTo(outer, 9);
		// So the space a square's label leaves is a smaller share of it as it grows
		expect(labelReach(radius, true, 0, SHAPE_SQUARE)).toBeLessThan(
			displayRadius(radius, true, 0, SHAPE_SQUARE),
		);
	});

	it("goes to a triangle's point where the label is where the point is, and nearer to a side", () => {
		const point = labelReach(1, false, 0, SHAPE_TRIANGLE, 0);
		expect(point).toBeCloseTo(displayRadius(1, false, 0, SHAPE_TRIANGLE), 9);
		// Straight behind the point is the middle of the side across from it, half as far
		expect(labelReach(1, false, 0, SHAPE_TRIANGLE, Math.PI)).toBeCloseTo(
			point / 2,
			9,
		);
		// And it only gets nearer as the label turns from the point
		let last = point;
		for (const turn of [0.1, 0.3, 0.5]) {
			const reach = labelReach(1, false, 0, SHAPE_TRIANGLE, turn);
			expect(reach).toBeLessThanOrEqual(last + 1e-9);
			last = reach;
		}
		// The same either way round
		expect(labelReach(1, false, 0, SHAPE_TRIANGLE, 0.4)).toBeCloseTo(
			labelReach(1, false, 0, SHAPE_TRIANGLE, -0.4),
			9,
		);
	});

	it("is never farther than the shape's corners", () => {
		for (const shape of [SHAPE_SQUARE, SHAPE_TRIANGLE]) {
			for (const ring of [false, true]) {
				for (let turn = -Math.PI; turn <= Math.PI; turn += 0.2) {
					expect(labelReach(5, ring, 0.2, shape, turn)).toBeLessThanOrEqual(
						displayRadius(5, ring, 0.2, shape) + 1e-9,
					);
				}
			}
		}
	});
});
