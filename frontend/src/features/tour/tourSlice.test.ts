import { describe, expect, it } from "vitest";
import { STEPS } from "./steps";
import { back, end, next, start, tourSlice } from "./tourSlice";

const reduce = tourSlice.reducer;
const begun = reduce(undefined, start());

describe("tourSlice", () => {
	it("is not running until it is started, at the first step", () => {
		expect(reduce(undefined, { type: "other" })).toEqual({
			active: false,
			step: 0,
		});
		expect(begun).toEqual({ active: true, step: 0 });
	});

	it("goes forward and back, but not before the first step", () => {
		const second = reduce(begun, next());
		expect(second).toMatchObject({ step: 1 });
		expect(reduce(second, back())).toMatchObject({ step: 0 });
		expect(reduce(begun, back()).step).toBe(0);
	});

	it("ends past the last step, and at once when ended", () => {
		const atLast = {
			active: true,
			step: STEPS.length - 1,
		};
		expect(reduce(atLast, next()).active).toBe(false);
		expect(reduce(reduce(begun, next()), end())).toEqual({
			active: false,
			step: 0,
		});
	});

	it("starts again at the first step", () => {
		expect(reduce(reduce(begun, next()), end()).step).toBe(0);
		expect(reduce(reduce(begun, next()), start()).step).toBe(0);
	});
});

describe("STEPS", () => {
	it("each has its own id, and what to say", () => {
		expect(new Set(STEPS.map((step) => step.id)).size).toBe(STEPS.length);
		for (const step of STEPS) {
			expect(step.title).not.toBe("");
			expect([step.body].flat().join("")).not.toBe("");
		}
	});
});
