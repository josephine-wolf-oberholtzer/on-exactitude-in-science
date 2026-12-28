import { displayRadius } from "../layers/VertexLayer";
import type { Layout } from "../simulation/GraphSimulation";

/** Pixels beyond a vertex's edge that still count as on it, so that small ones can be caught */
export const HIT_SLOP_PIXELS = 3;

/**
 * The vertex at a world point, as its place in the layout, or -1 if none is.
 *
 * Where several are under the point, the smallest wins, since a small vertex is
 * likely to lie over the ring of a large one; and of equals, the later, which is
 * drawn on top.
 *
 * @param pixel How big a pixel is in world units, for the minimum size and slop
 */
export const findVertex = (
	layout: Layout,
	x: number,
	y: number,
	pixel: number,
): number => {
	const { childCounts, radii, shapes, vertices } = layout;
	let found = -1;
	let foundRadius = Infinity;
	for (let i = 0; i < radii.length; i++) {
		const reach =
			displayRadius(radii[i], childCounts[i] > 0, pixel, shapes[i]) +
			HIT_SLOP_PIXELS * pixel;
		const dx = vertices[2 * i] - x;
		const dy = vertices[2 * i + 1] - y;
		if (dx * dx + dy * dy <= reach * reach && reach <= foundRadius) {
			found = i;
			foundRadius = reach;
		}
	}
	return found;
};

/** Pixels either side of an edge's line that still count as on it */
export const EDGE_HIT_PIXELS = 5;
/** Straight pieces an edge's curve is cut into to measure how near it is */
const EDGE_HIT_SEGMENTS = 12;

const distanceToSegment = (
	x: number,
	y: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
): number => {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const lengthSquared = dx * dx + dy * dy;
	const t =
		lengthSquared === 0
			? 0
			: Math.max(
					0,
					Math.min(1, ((x - x0) * dx + (y - y0) * dy) / lengthSquared),
				);
	return Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy));
};

/**
 * The edge nearest a world point, as its place in the layout's edges, and how
 * far along its curve that point is, from 0 at its source to 1 at its target.
 * Null if none is within a few pixels of it.
 *
 * An edge is a quadratic Bézier curve, which an alias is not: it is straight. The
 * curve is cut into short straight pieces to measure against. The test is for a
 * click, and not for each move of the pointer, so it looks at every edge.
 *
 * @param pixel How big a pixel is in world units
 */
export const findEdgeHit = (
	layout: Layout,
	x: number,
	y: number,
	pixel: number,
): { index: number; t: number } | null => {
	const { controls, edges, vertices } = layout;
	const reach = EDGE_HIT_PIXELS * pixel;
	let found: { index: number; t: number } | null = null;
	let foundDistance = Infinity;
	for (let i = 0; i < edges.length; i++) {
		const edge = edges[i];
		const x0 = vertices[2 * edge.source];
		const y0 = vertices[2 * edge.source + 1];
		const x1 = vertices[2 * edge.target];
		const y1 = vertices[2 * edge.target + 1];
		const cx = edge.alias ? (x0 + x1) / 2 : controls[2 * edge.control];
		const cy = edge.alias ? (y0 + y1) / 2 : controls[2 * edge.control + 1];
		// A curve lies inside the box round its three points
		if (
			x < Math.min(x0, x1, cx) - reach ||
			x > Math.max(x0, x1, cx) + reach ||
			y < Math.min(y0, y1, cy) - reach ||
			y > Math.max(y0, y1, cy) + reach
		) {
			continue;
		}
		let px = x0;
		let py = y0;
		for (let k = 1; k <= EDGE_HIT_SEGMENTS; k++) {
			const t = k / EDGE_HIT_SEGMENTS;
			const s = 1 - t;
			const qx = s * s * x0 + 2 * s * t * cx + t * t * x1;
			const qy = s * s * y0 + 2 * s * t * cy + t * t * y1;
			const distance = distanceToSegment(x, y, px, py, qx, qy);
			if (distance <= reach && distance < foundDistance) {
				// How far along this piece the nearest point is
				const dx = qx - px;
				const dy = qy - py;
				const length = dx * dx + dy * dy;
				const along =
					length === 0
						? 0
						: Math.max(
								0,
								Math.min(1, ((x - px) * dx + (y - py) * dy) / length),
							);
				found = { index: i, t: (k - 1 + along) / EDGE_HIT_SEGMENTS };
				foundDistance = distance;
			}
			px = qx;
			py = qy;
		}
	}
	return found;
};

/**
 * The edge nearest a world point, as its place in the layout's edges, or -1 if
 * none is within a few pixels of it.
 *
 * @param pixel How big a pixel is in world units
 */
export const findEdge = (
	layout: Layout,
	x: number,
	y: number,
	pixel: number,
): number => findEdgeHit(layout, x, y, pixel)?.index ?? -1;
