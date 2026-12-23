import { describe, expect, it } from "vitest";
import { chooseLabels, labelRect, Occupancy, type Rect } from "./placement";

const rect = (
	minX: number,
	minY: number,
	maxX: number,
	maxY: number,
): Rect => ({
	maxX,
	maxY,
	minX,
	minY,
});

describe("labelRect", () => {
	it("starts a little way off and runs along a rudder on the right", () => {
		expect(labelRect(100, 50, 1, 0, 10, 40, 20)).toEqual(
			rect(110, 40, 150, 60),
		);
	});

	it("ends at the start for a rudder on the left, so that it reads left to right", () => {
		expect(labelRect(100, 50, -1, 0, 10, 40, 20)).toEqual(rect(50, 40, 90, 60));
	});

	it("runs down from a rudder below, and up from one above", () => {
		const down = labelRect(100, 50, 0, 1, 10, 40, 20);
		expect([down.minX, down.maxX, down.minY, down.maxY]).toEqual([
			90, 110, 60, 100,
		]);
		const up = labelRect(100, 50, 0, -1, 10, 40, 20);
		expect([up.minX, up.maxX, up.minY, up.maxY]).toEqual([90, 110, 0, 40]);
	});

	it("is the box around a slanted label", () => {
		const s = Math.SQRT1_2;
		const box = labelRect(0, 0, s, s, 0, 10, 0);
		expect(box.minX).toBeCloseTo(0);
		expect(box.maxX).toBeCloseTo(10 * s);
		expect(box.maxY).toBeCloseTo(10 * s);
	});
});

describe("Occupancy", () => {
	it("takes a place that is free, and not one that is not", () => {
		const occupancy = new Occupancy();
		expect(occupancy.tryInsert(rect(0, 0, 50, 20))).toBe(true);
		expect(occupancy.tryInsert(rect(40, 10, 90, 30))).toBe(false);
		expect(occupancy.tryInsert(rect(60, 0, 90, 20))).toBe(true);
	});

	it("lets boxes that only touch be", () => {
		const occupancy = new Occupancy();
		occupancy.insert(rect(0, 0, 50, 20));
		expect(occupancy.overlaps(rect(50, 0, 100, 20))).toBe(false);
		expect(occupancy.overlaps(rect(0, 20, 50, 40))).toBe(false);
	});

	it("finds a large box across many cells, and boxes on negative coordinates", () => {
		const occupancy = new Occupancy(16);
		occupancy.insert(rect(-500, -500, 500, 500));
		expect(occupancy.overlaps(rect(300, 300, 310, 310))).toBe(true);
		expect(occupancy.overlaps(rect(-310, -310, -300, -300))).toBe(true);
		expect(occupancy.overlaps(rect(501, 0, 510, 10))).toBe(false);
	});

	it("does not mistake distant cells for each other", () => {
		const occupancy = new Occupancy(10);
		occupancy.insert(rect(0, 0, 5, 5));
		expect(
			occupancy.overlaps(rect(0, 2_000_003 * 10, 5, 2_000_003 * 10 + 5)),
		).toBe(false);
	});
});

describe("chooseLabels", () => {
	const boxes: (Rect | null)[] = [
		rect(0, 0, 50, 20),
		rect(10, 5, 60, 25), // covers 0
		rect(100, 0, 150, 20),
		null, // off the screen
		rect(30, 10, 80, 30), // covers 0 and 1
	];
	const rectOf = (i: number) => boxes[i];
	const order = [0, 1, 2, 3, 4];

	it("takes the most wanted of those that cover each other, and skips what is off", () => {
		expect(chooseLabels(order, rectOf, { max: 10 })).toEqual([0, 2]);
	});

	it("puts first what comes first", () => {
		expect(chooseLabels([4, 1, 0, 2], rectOf, { max: 10 })).toEqual([4, 2]);
	});

	it("stops at the most", () => {
		expect(chooseLabels(order, rectOf, { max: 1 })).toEqual([0]);
	});

	it("always has the forced one, before anything, even if it was not wanted", () => {
		expect(chooseLabels(order, rectOf, { forced: 4, max: 10 })).toEqual([4, 2]);
	});

	it("has each of a list of forced ones", () => {
		expect(chooseLabels(order, rectOf, { forced: [4, 2], max: 10 })).toEqual([
			4, 2,
		]);
	});

	it("does not force what is off the screen", () => {
		expect(chooseLabels(order, rectOf, { forced: 3, max: 10 })).toEqual([0, 2]);
	});

	it("keeps what was shown before, if it still fits, ahead of what is wanted more", () => {
		expect(
			chooseLabels(order, rectOf, { max: 10, previous: new Set([1]) }),
		).toEqual([1, 2]);
	});

	it("drops what was shown before, if it no longer fits, or is gone", () => {
		expect(
			chooseLabels(order, rectOf, { max: 10, previous: new Set([3, 9]) }),
		).toEqual([0, 2]);
	});

	it("has nothing to choose from nothing", () => {
		expect(chooseLabels([], rectOf, { max: 10 })).toEqual([]);
	});
});
