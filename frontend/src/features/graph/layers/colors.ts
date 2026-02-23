import { Color } from "three";

/** ColorBrewer's Spectral, from red to purple: the ramp the archive used. */
const SPECTRAL = [
	"#9e0142",
	"#d53e4f",
	"#f46d43",
	"#fdae61",
	"#fee08b",
	"#ffffbf",
	"#e6f598",
	"#abdda4",
	"#66c2a5",
	"#3288bd",
	"#5e4fa2",
].map((hex) => new Color(hex));

const scratch = new Color();

/**
 * A color on the Spectral ramp, for ``t`` from 0 (red) to 1 (purple), blended in
 * linear space between its stops. The same Color is returned every time.
 */
export const spectral = (t: number): Color => {
	const position = Math.min(1, Math.max(0, t)) * (SPECTRAL.length - 1);
	const i = Math.min(Math.floor(position), SPECTRAL.length - 2);
	return scratch.copy(SPECTRAL[i]).lerp(SPECTRAL[i + 1], position - i);
};

/**
 * Where on the ramp each vertex goes: the center is at red, and the furthest
 * from it at purple.
 */
export const distanceRamp = (distances: Float32Array): Float32Array => {
	const furthest = Math.max(1, ...distances);
	return Float32Array.from(distances, (distance) => distance / furthest);
};

/** The color of each vertex, as r, g, b in linear space, in the order of the layout */
export const vertexColors = (distances: Float32Array): Float32Array => {
	const ramp = distanceRamp(distances);
	const colors = new Float32Array(distances.length * 3);
	for (let i = 0; i < ramp.length; i++) {
		spectral(ramp[i]).toArray(colors, 3 * i);
	}
	return colors;
};
