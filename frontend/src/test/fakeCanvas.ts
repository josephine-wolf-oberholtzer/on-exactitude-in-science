import { vi } from "vitest";

/** A 2D context that draws nothing, and measures text as 7 pixels a character. */
export const fakeContext = () => ({
	clearRect: vi.fn(),
	fillStyle: "",
	fillText: vi.fn(),
	font: "",
	lineJoin: "",
	lineWidth: 0,
	measureText: (text: string) => ({ width: text.length * 7 }),
	strokeStyle: "",
	strokeText: vi.fn(),
	textBaseline: "",
});

/** For an atlas, which jsdom has no canvas to make for. */
export const fakeCanvasFactory = () => {
	const context = fakeContext();
	const createCanvas = (width: number, height: number) =>
		({
			getContext: () => context,
			height,
			width,
		}) as unknown as HTMLCanvasElement;
	return { context, createCanvas };
};
