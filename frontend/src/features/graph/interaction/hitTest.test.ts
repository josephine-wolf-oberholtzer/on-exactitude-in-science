import { describe, expect, it } from "vitest";
import { BORDER_PIXELS } from "../layers/VertexLayer";
import type { Layout } from "../simulation/GraphSimulation";
import {
	EDGE_HIT_PIXELS,
	findEdge,
	findEdgeHit,
	findVertex,
	HIT_SLOP_PIXELS,
} from "./hitTest";

const layout = (
	vertices: number[],
	radii: number[],
	childCounts: number[],
): Layout => ({
	childCounts: Uint32Array.from(childCounts),
	controls: new Float32Array(0),
	distances: new Float32Array(radii.length),
	edges: [],
	names: radii.map((_, i) => `A${i}`),
	radii: Float32Array.from(radii),
	rudders: new Float32Array(vertices.length),
	hasMore: new Uint8Array(radii.length),
	hasVideos: new Uint8Array(radii.length),
	shapes: new Uint8Array(radii.length),
	vertexIds: radii.map((_, i) => `a${i}`),
	vertexIndex: new Map(),
	vertices: Float32Array.from(vertices),
});

describe("findVertex with shapes", () => {
	it("reaches as far as a shape's corners, and a track no further than its small size", () => {
		const base = layout([0, 0, 100, 0], [1, 1], [0, 0]);
		const shaped = (...shapes: number[]): Layout => ({
			...base,
			shapes: Uint8Array.from(shapes),
		});
		// Pixel 0.1: a circle's core is 0.75 across at least, with a border outside
		// it, and the slop is 0.3
		const pixel = 0.1;
		const circle = shaped(0, 0);
		const square = shaped(1, 0);
		const track = shaped(3, 0);
		const slop = HIT_SLOP_PIXELS * pixel + BORDER_PIXELS * pixel;
		const edgeOfCircle = 0.75 + slop + 0.05;
		expect(findVertex(circle, edgeOfCircle, 0, pixel)).toBe(-1);
		expect(findVertex(square, edgeOfCircle, 0, pixel)).toBe(0);
		// A track is a little smaller than a circle, at this zoom, and reaches less
		expect(findVertex(track, 0.6 + slop + 0.05, 0, pixel)).toBe(-1);
	});
});

describe("findVertex", () => {
	it("finds nothing in an empty graph, or in empty space", () => {
		expect(findVertex(layout([], [], []), 0, 0, 1)).toBe(-1);
		expect(findVertex(layout([0, 0], [1], [0]), 50, 50, 1)).toBe(-1);
	});

	it("finds a vertex by its core, with a little slop", () => {
		const one = layout([0, 0], [1], [0]);
		expect(findVertex(one, 0.5, 0, 1)).toBe(0);
		// The core, its border outside it, and the slop outside that
		const reach = 0.75 + BORDER_PIXELS + HIT_SLOP_PIXELS;
		expect(findVertex(one, reach - 0.1, 0, 1)).toBe(0);
		expect(findVertex(one, reach + 0.5, 0, 1)).toBe(-1);
	});

	it("finds a vertex with children by the whole of its ring", () => {
		const ringed = layout([0, 0], [5], [24]);
		expect(findVertex(ringed, 4, 0, 1)).toBe(0);
		const bare = layout([0, 0], [5], [0]);
		// A bare one reaches no further than its core (a pixel at least), border and slop
		expect(
			findVertex(bare, 1 + BORDER_PIXELS + HIT_SLOP_PIXELS + 1, 0, 1),
		).toBe(-1);
	});

	it("allows more world units for a pixel when zoomed out, and never too small to catch", () => {
		const one = layout([0, 0], [1], [0]);
		// At 10 world units a pixel, a vertex is at least 1 pixel's radius, with its
		// border of 1.5 pixels and 3 pixels of slop
		expect(findVertex(one, 45, 0, 10)).toBe(0);
		expect(findVertex(one, 65, 0, 10)).toBe(-1);
	});

	it("prefers the smaller vertex where a large one's ring is under it", () => {
		const both = layout([0, 0, 2, 0], [10, 1], [99, 0]);
		expect(findVertex(both, 2, 0, 1)).toBe(1);
		expect(findVertex(both, -6, 0, 1)).toBe(0);
	});

	it("prefers the later of equals, which is drawn on top", () => {
		expect(findVertex(layout([0, 0, 0, 0], [1, 1], [0, 0]), 0, 0, 1)).toBe(1);
	});
});

describe("findEdge", () => {
	// a0 (0, 0) to a1 (100, 0), bending toward (50, 60); a1 to a2 (100, 100), an alias, straight
	const graph = (): Layout => ({
		...layout([0, 0, 100, 0, 100, 100], [1, 1, 1], [0, 0, 0]),
		controls: Float32Array.of(50, 60, 0, 999),
		edges: [
			{ alias: false, control: 0, key: "curve", source: 0, target: 1 },
			{ alias: true, control: 1, key: "alias", source: 1, target: 2 },
		],
	});

	it("finds nothing without edges, or away from them", () => {
		expect(findEdge(layout([], [], []), 0, 0, 1)).toBe(-1);
		expect(findEdge(graph(), 50, 90, 1)).toBe(-1);
		expect(findEdge(graph(), 500, 500, 1)).toBe(-1);
	});

	it("finds a curve where it bends, and not along the straight line between its ends", () => {
		// Halfway along, the curve is halfway to its control point: (50, 30)
		expect(findEdge(graph(), 50, 30, 1)).toBe(0);
		expect(findEdge(graph(), 50, 30 + EDGE_HIT_PIXELS - 1, 1)).toBe(0);
		expect(findEdge(graph(), 50, 0, 1)).toBe(-1);
	});

	it("finds an alias along a straight line, whatever its control point", () => {
		expect(findEdge(graph(), 100, 50, 1)).toBe(1);
		expect(findEdge(graph(), 104, 50, 1)).toBe(1);
		expect(findEdge(graph(), 999, 999, 1)).toBe(-1);
	});

	it("allows more world units for a pixel when zoomed out", () => {
		expect(findEdge(graph(), 100 + 3 * EDGE_HIT_PIXELS, 50, 1)).toBe(-1);
		expect(findEdge(graph(), 100 + 3 * EDGE_HIT_PIXELS, 50, 4)).toBe(1);
	});

	it("finds the nearer of two edges", () => {
		const crossing: Layout = {
			...layout([0, 0, 100, 0, 0, 3, 100, 3], [1, 1, 1, 1], [0, 0, 0, 0]),
			controls: new Float32Array(0),
			edges: [
				{ alias: true, control: 0, key: "far", source: 0, target: 1 },
				{ alias: true, control: 0, key: "near", source: 2, target: 3 },
			],
		};
		expect(findEdge(crossing, 50, 2, 1)).toBe(1);
		expect(findEdge(crossing, 50, 1, 1)).toBe(0);
	});

	it("says how far along the curve the point is", () => {
		// An alias is a straight line, from (100, 0) to (100, 100)
		expect(findEdgeHit(graph(), 100, 25, 1)?.index).toBe(1);
		expect(findEdgeHit(graph(), 100, 25, 1)?.t).toBeCloseTo(0.25, 6);
		expect(findEdgeHit(graph(), 102, 80, 1)?.t).toBeCloseTo(0.8, 6);
		// The curve is halfway at (50, 30)
		expect(findEdgeHit(graph(), 50, 30, 1)?.t).toBeCloseTo(0.5, 2);
		expect(findEdgeHit(graph(), 500, 500, 1)).toBeNull();
	});
});
