import type { Color } from "three";
import { describe, expect, it } from "vitest";
import { distanceRamp, spectral } from "./colors";

const hex = (color: Color) => `#${color.getHexString()}`;

describe("spectral", () => {
	it("runs from red to purple", () => {
		expect(hex(spectral(0))).toBe("#9e0142");
		expect(hex(spectral(1))).toBe("#5e4fa2");
		expect(hex(spectral(0.5))).toBe("#ffffbf");
	});

	it("blends between stops, and stays on the ramp", () => {
		const between = spectral(0.05).clone();
		expect(hex(between)).not.toBe("#9e0142");
		expect(hex(between)).not.toBe("#d53e4f");
		expect(hex(spectral(-3))).toBe("#9e0142");
		expect(hex(spectral(7))).toBe("#5e4fa2");
	});
});

describe("distanceRamp", () => {
	it("puts the furthest vertex at the end", () => {
		expect(Array.from(distanceRamp(Float32Array.of(0, 1, 2, 4)))).toEqual([
			0, 0.25, 0.5, 1,
		]);
	});

	it("does not divide by nothing for a lone center", () => {
		expect(Array.from(distanceRamp(Float32Array.of(0)))).toEqual([0]);
		expect(Array.from(distanceRamp(new Float32Array(0)))).toEqual([]);
	});
});
