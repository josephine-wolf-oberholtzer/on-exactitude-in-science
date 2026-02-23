import { describe, expect, it } from "vitest";
import { toSimulationVertex } from "./input";
import {
	SHAPE_CIRCLE,
	SHAPE_HOLLOW_CIRCLE,
	SHAPE_SQUARE,
	SHAPE_STAR,
	SHAPE_TRIANGLE,
	shapeOfLabel,
} from "./shapes";

describe("shapeOfLabel", () => {
	it("makes companies squares, artists triangles, masters stars, tracks hollow, and the rest circles", () => {
		expect(shapeOfLabel("company")).toBe(SHAPE_SQUARE);
		expect(shapeOfLabel("artist")).toBe(SHAPE_TRIANGLE);
		expect(shapeOfLabel("track")).toBe(SHAPE_HOLLOW_CIRCLE);
		expect(shapeOfLabel("release")).toBe(SHAPE_CIRCLE);
		expect(shapeOfLabel("master")).toBe(SHAPE_STAR);
		expect(shapeOfLabel("something else")).toBe(SHAPE_CIRCLE);
	});

	it("gives each shape a number of its own", () => {
		const numbers = [
			SHAPE_CIRCLE,
			SHAPE_SQUARE,
			SHAPE_TRIANGLE,
			SHAPE_HOLLOW_CIRCLE,
			SHAPE_STAR,
		];
		expect(new Set(numbers).size).toBe(5);
	});
});

describe("toSimulationVertex", () => {
	it("carries the shape of the vertex's label", () => {
		const vertex = (label: string) =>
			toSimulationVertex({
				distance: 0,
				eid: 1,
				id: "x",
				label,
				name: "X",
			} as never);
		expect(vertex("company").shape).toBe(SHAPE_SQUARE);
		expect(vertex("master").shape).toBe(SHAPE_STAR);
	});

	it("names a track by its position too, and anything else by its name", () => {
		const named = (label: string, position?: string | null) =>
			toSimulationVertex({
				distance: 0,
				eid: 1,
				id: "x",
				label,
				name: "Xtal",
				position,
			} as never).name;
		expect(named("track", "A2")).toBe("A2 · Xtal");
		expect(named("track", null)).toBe("Xtal");
		expect(named("track")).toBe("Xtal");
		// Only a track has a position that means anything
		expect(named("release", "A2")).toBe("Xtal");
	});
});
