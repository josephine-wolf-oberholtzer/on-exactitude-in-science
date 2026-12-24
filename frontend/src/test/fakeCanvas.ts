import { vi } from "vitest";

/** A 2D context that draws nothing, and measures text as 7 pixels a character. */
export const fakeContext = () => ({
	clearRect: vi.fn(),
	fill: vi.fn(),
	fillStyle: "",
	fillText: vi.fn(),
	font: "",
	lineJoin: "",
	lineWidth: 0,
	restore: vi.fn(),
	save: vi.fn(),
	scale: vi.fn(),
	measureText: (text: string) => ({ width: text.length * 7 }),
	stroke: vi.fn(),
	strokeStyle: "",
	strokeText: vi.fn(),
	textBaseline: "",
	translate: vi.fn(),
});

/** For an atlas, which jsdom has no canvas to make for. */
export const fakeCanvasFactory = () => {
	// jsdom has no paths to draw either
	globalThis.Path2D ??= class {} as unknown as typeof Path2D;
	const context = fakeContext();
	const createCanvas = (width: number, height: number) =>
		({
			getContext: () => context,
			height,
			width,
		}) as unknown as HTMLCanvasElement;
	return { context, createCanvas };
};
