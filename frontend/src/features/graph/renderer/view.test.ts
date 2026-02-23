import { describe, expect, it } from "vitest";
import {
	boundsOf,
	easeView,
	fitView,
	MAX_ZOOM,
	MIN_ZOOM,
	panBy,
	screenToWorld,
	viewsMatch,
	zoomAt,
} from "./view";

describe("boundsOf", () => {
	it("is undefined for nothing", () => {
		expect(boundsOf(new Float32Array(0))).toBeUndefined();
	});

	it("surrounds the centers", () => {
		expect(boundsOf(Float32Array.of(0, 0, 10, -4, -2, 6))).toEqual({
			maxX: 10,
			maxY: 6,
			minX: -2,
			minY: -4,
		});
	});

	it("surrounds the radii as well", () => {
		expect(
			boundsOf(Float32Array.of(0, 0, 10, 0), Float32Array.of(1, 3)),
		).toEqual({
			maxX: 13,
			maxY: 3,
			minX: -1,
			minY: -3,
		});
	});
});

describe("fitView", () => {
	const bounds = { maxX: 100, maxY: 50, minX: -100, minY: -50 };

	it("centers on the bounds", () => {
		const view = fitView(
			{ maxX: 30, maxY: 20, minX: 10, minY: 0 },
			400,
			300,
			0,
		);
		expect(view.x).toBe(20);
		expect(view.y).toBe(10);
	});

	it("zooms to the tighter dimension, less the padding", () => {
		// 200 wide in 400 - 2 * 50 = 300 pixels; 100 high in 300 - 100 = 200 pixels
		expect(fitView(bounds, 400, 300, 50).zoom).toBeCloseTo(1.5);
		expect(fitView(bounds, 400, 800, 50).zoom).toBeCloseTo(1.5);
		expect(fitView(bounds, 1000, 300, 50).zoom).toBeCloseTo(2);
	});

	it("can instead fill the viewport, zooming to the looser dimension", () => {
		expect(fitView(bounds, 400, 300, 50, "cover").zoom).toBeCloseTo(2);
		expect(fitView(bounds, 1000, 300, 50, "cover").zoom).toBeCloseTo(4.5);
		expect(fitView(bounds, 400, 300, 50, "contain").zoom).toBeCloseTo(1.5);
	});

	it("limits the zoom, for a single point or a huge graph", () => {
		const point = { maxX: 1, maxY: 1, minX: 1, minY: 1 };
		expect(fitView(point, 400, 300).zoom).toBe(MAX_ZOOM);
		const huge = { maxX: 1e9, maxY: 1e9, minX: -1e9, minY: -1e9 };
		expect(fitView(huge, 400, 300).zoom).toBe(MIN_ZOOM);
	});

	it("survives a viewport smaller than its padding", () => {
		expect(fitView(bounds, 10, 10, 64).zoom).toBeGreaterThan(0);
	});
});

describe("easeView", () => {
	it("goes the fraction of the way", () => {
		const view = easeView(
			{ x: 0, y: 0, zoom: 1 },
			{ x: 10, y: -20, zoom: 4 },
			0.5,
		);
		expect(view.x).toBe(5);
		expect(view.y).toBe(-10);
		expect(view.zoom).toBeCloseTo(2);
	});

	it("arrives", () => {
		const to = { x: 3, y: 4, zoom: 0.2 };
		expect(easeView({ x: 0, y: 0, zoom: 1 }, to, 1)).toEqual(to);
	});
});

describe("viewsMatch", () => {
	it("tolerates less than a quarter of a pixel", () => {
		const a = { x: 0, y: 0, zoom: 2 };
		expect(viewsMatch(a, { ...a, x: 0.1 })).toBe(true);
		expect(viewsMatch(a, { ...a, x: 1 })).toBe(false);
		expect(viewsMatch(a, { ...a, zoom: 2.001 })).toBe(true);
		expect(viewsMatch(a, { ...a, zoom: 2.2 })).toBe(false);
	});
});

describe("screenToWorld", () => {
	it("maps the middle of the viewport to the view's center", () => {
		expect(screenToWorld({ x: 7, y: -3, zoom: 2 }, 800, 600, 400, 300)).toEqual(
			{
				x: 7,
				y: -3,
			},
		);
	});

	it("scales by the zoom, with y running down", () => {
		expect(screenToWorld({ x: 0, y: 0, zoom: 2 }, 800, 600, 500, 400)).toEqual({
			x: 50,
			y: 50,
		});
	});
});

describe("zoomAt", () => {
	it("keeps the world point under the cursor where it is", () => {
		const view = { x: 10, y: -20, zoom: 1.5 };
		const before = screenToWorld(view, 800, 600, 123, 456);
		const zoomed = zoomAt(view, 800, 600, 123, 456, 3);
		expect(zoomed.zoom).toBeCloseTo(4.5);
		const after = screenToWorld(zoomed, 800, 600, 123, 456);
		expect(after.x).toBeCloseTo(before.x);
		expect(after.y).toBeCloseTo(before.y);
	});

	it("limits the zoom, and still keeps the point in place", () => {
		const view = { x: 0, y: 0, zoom: MAX_ZOOM / 2 };
		const zoomed = zoomAt(view, 800, 600, 700, 100, 100);
		expect(zoomed.zoom).toBe(MAX_ZOOM);
		const before = screenToWorld(view, 800, 600, 700, 100);
		const after = screenToWorld(zoomed, 800, 600, 700, 100);
		expect(after.x).toBeCloseTo(before.x);
		expect(zoomAt(view, 800, 600, 0, 0, 1e-9).zoom).toBe(MIN_ZOOM);
	});

	it("leaves the center alone when zooming on it", () => {
		const zoomed = zoomAt({ x: 5, y: 6, zoom: 1 }, 800, 600, 400, 300, 2);
		expect([zoomed.x, zoomed.y]).toEqual([5, 6]);
	});
});

describe("panBy", () => {
	it("moves the view against the drag, by pixels over the zoom", () => {
		expect(panBy({ x: 0, y: 0, zoom: 2 }, 10, -20)).toEqual({
			x: -5,
			y: 10,
			zoom: 2,
		});
	});
});
