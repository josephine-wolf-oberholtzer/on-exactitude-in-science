import { describe, expect, it } from "vitest";
import { fakeCanvasFactory } from "../../../../test/fakeCanvas";
import {
	ATLAS_SIZE,
	LABEL_HEIGHT,
	LabelAtlas,
	MAX_TEXT_WIDTH,
	PADDING,
} from "./LabelAtlas";

const make = (scale = 1) => {
	const { context, createCanvas } = fakeCanvasFactory();
	return { atlas: new LabelAtlas({ createCanvas, scale }), context };
};

describe("LabelAtlas", () => {
	it("is as wide as its text and padding, without drawing", () => {
		const { atlas, context } = make();
		expect(atlas.measure("abc")).toBe(3 * 7 + 2 * PADDING);
		expect(context.fillText).not.toHaveBeenCalled();
		expect(atlas.size).toBe(0);
	});

	it("cuts a long name short with an ellipsis, to fit", () => {
		const { atlas, context } = make();
		const name = "x".repeat(100);
		expect(atlas.measure(name)).toBeLessThanOrEqual(
			MAX_TEXT_WIDTH + 2 * PADDING,
		);
		expect(atlas.measure(name)).toBeGreaterThan(MAX_TEXT_WIDTH - 10);
		atlas.get(name);
		const drawn = context.fillText.mock.calls[0][0] as string;
		expect(drawn.endsWith("…")).toBe(true);
		expect(drawn.length).toBeLessThan(name.length);
	});

	it("leaves a name that fits as it is", () => {
		const { atlas, context } = make();
		atlas.get("Björk");
		expect(context.fillText.mock.calls[0][0]).toBe("Björk");
	});

	it("draws a label once, outlined, and gives where it is", () => {
		const { atlas, context } = make();
		const entry = atlas.get("abc");
		expect(context.strokeText).toHaveBeenCalledTimes(1);
		expect(context.fillText).toHaveBeenCalledTimes(1);
		expect(entry.width).toBe(27);
		expect(entry.height).toBe(LABEL_HEIGHT);
		expect([entry.u0, entry.v0]).toEqual([0, 1]);
		expect(entry.u1).toBeCloseTo(27 / ATLAS_SIZE);
		expect(entry.v1).toBeCloseTo(1 - LABEL_HEIGHT / ATLAS_SIZE);
		expect(atlas.get("abc")).toBe(entry);
		expect(context.fillText).toHaveBeenCalledTimes(1);
	});

	it("puts labels side by side, and starts a row when one is full", () => {
		const { atlas } = make();
		const first = atlas.get("abc");
		const second = atlas.get("defg");
		expect(second.u0).toBeCloseTo(first.u1);
		expect(second.v0).toBe(first.v0);
		// Enough 220 px labels to fill a row
		const entries = [first, second];
		for (let i = 0; i < 12; i++) {
			entries.push(atlas.get(`${"w".repeat(30)}${i}`));
		}
		const wrapped = entries.find((entry) => entry.v0 < first.v0);
		expect(wrapped?.u0).toBe(0);
		expect(wrapped?.v0).toBeCloseTo(first.v1);
	});

	it("draws at the scale of the screen, and measures in CSS pixels", () => {
		const { atlas } = make(2);
		// 7 pixels a character at the scale, so half that in CSS pixels
		expect(atlas.measure("abcd")).toBeCloseTo(4 * 3.5 + 2 * PADDING);
		const entry = atlas.get("abcd");
		expect(entry.width).toBeCloseTo(4 * 3.5 + 2 * PADDING);
		expect(entry.u1 * atlas.dimension).toBeCloseTo(Math.ceil(entry.width * 2));
		expect(entry.v1).toBeCloseTo(1 - (LABEL_HEIGHT * 2) / atlas.dimension);
	});

	it("is larger at a greater scale, to hold as many labels", () => {
		expect(make(1).atlas.dimension).toBe(ATLAS_SIZE);
		expect(make(2).atlas.dimension).toBe(2 * ATLAS_SIZE);
	});

	it("says how many names fit at once, from the first", () => {
		const { atlas } = make();
		const wide = (n: number) =>
			Array.from({ length: n }, (_, i) => `${"m".repeat(31)}${i}`);
		expect(atlas.fit([])).toBe(0);
		expect(atlas.fit(wide(10))).toBe(10);
		const fits = atlas.fit(wide(2000));
		expect(fits).toBeGreaterThan(500);
		expect(fits).toBeLessThan(2000);
		// What fits does fit, without the atlas being cleared
		const generation = atlas.generation;
		for (const name of wide(2000).slice(0, fits)) {
			atlas.get(name);
		}
		expect(atlas.generation).toBe(generation);
	});

	it("fits more of narrower names", () => {
		const { atlas } = make();
		const short = Array.from({ length: 4000 }, (_, i) => `n${i}`);
		const wide = short.map((name) => `${name}${"m".repeat(30)}`);
		expect(atlas.fit(short)).toBeGreaterThan(atlas.fit(wide));
	});

	it("is dirty until it is uploaded", () => {
		const { atlas } = make();
		expect(atlas.dirty).toBe(false);
		atlas.get("abc");
		expect(atlas.dirty).toBe(true);
	});

	it("starts over when it is full, and says so", () => {
		const { atlas, context } = make();
		const generation = atlas.generation;
		const names: string[] = [];
		// More than can fit: 2048 / 20 rows, of 9 labels each at most
		for (let i = 0; i < 1000; i++) {
			names.push(`${"m".repeat(31)}${i}`);
			atlas.get(names[i]);
			if (atlas.generation !== generation) {
				break;
			}
		}
		expect(atlas.generation).toBe(generation + 1);
		expect(context.clearRect).toHaveBeenCalledTimes(1);
		// What was drawn is gone, and the label that did not fit is the first of the new
		expect(atlas.size).toBe(1);
		expect(atlas.get(names[names.length - 1]).u0).toBe(0);
	});

	it("gives the texture a sharp, unmipped filter", () => {
		const { atlas } = make();
		expect(atlas.texture.generateMipmaps).toBe(false);
	});

	it("needs a canvas that can draw", () => {
		expect(
			() =>
				new LabelAtlas({
					createCanvas: () =>
						({ getContext: () => null }) as unknown as HTMLCanvasElement,
				}),
		).toThrow();
	});

	it("draws an icon once, in a square cell, with the outline of a label", () => {
		const { atlas, context } = make();
		const entry = atlas.icon("videos", "M0 0h24v24H0z");
		expect(entry.width).toBe(LABEL_HEIGHT);
		expect(entry.height).toBe(LABEL_HEIGHT);
		expect(atlas.icon("videos", "M0 0h24v24H0z")).toBe(entry);
		expect(context.stroke).toHaveBeenCalledTimes(1);
		expect(context.fill).toHaveBeenCalledTimes(1);
		// It does not collide with a label of the same name
		expect(atlas.get("videos")).not.toBe(entry);
	});
});
