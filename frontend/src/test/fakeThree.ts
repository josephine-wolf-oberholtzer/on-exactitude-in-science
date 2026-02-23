import { vi } from "vitest";

/** Stands in for the WebGL renderer, which jsdom cannot make. */
export class FakeWebGLRenderer {
	static instances: FakeWebGLRenderer[] = [];
	dispose = vi.fn();
	domElement = document.createElement("canvas");
	forceContextLoss = vi.fn();
	render = vi.fn();
	setClearColor = vi.fn();
	setPixelRatio = vi.fn();
	setSize = vi.fn();

	constructor() {
		FakeWebGLRenderer.instances.push(this);
	}
}

/** For a ``vi.mock("three")`` factory: all of three, but with a renderer that draws nothing. */
export const fakeThree = (actual: typeof import("three")) => ({
	...actual,
	WebGLRenderer: FakeWebGLRenderer,
});

/** A container that reports a size, as jsdom lays nothing out. */
export const sizedContainer = (width: number, height: number) => {
	const container = document.createElement("div");
	Object.defineProperty(container, "clientWidth", {
		configurable: true,
		value: width,
	});
	Object.defineProperty(container, "clientHeight", {
		configurable: true,
		value: height,
	});
	document.body.appendChild(container);
	return container;
};

/** A ResizeObserver that can be fired by hand. */
export class FakeResizeObserver {
	static instances: FakeResizeObserver[] = [];
	disconnect = vi.fn();
	observe = vi.fn();
	callback: () => void;
	constructor(callback: () => void) {
		this.callback = callback;
		FakeResizeObserver.instances.push(this);
	}
}
