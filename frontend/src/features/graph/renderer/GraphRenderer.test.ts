import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	FakeResizeObserver,
	FakeWebGLRenderer,
	sizedContainer,
} from "../../../test/fakeThree";
import { GraphRenderer } from "./GraphRenderer";

vi.mock("three", async (importOriginal) =>
	(await import("../../../test/fakeThree")).fakeThree(await importOriginal()),
);

beforeEach(() => {
	vi.useFakeTimers({
		toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
	});
	vi.stubGlobal("ResizeObserver", FakeResizeObserver);
	FakeResizeObserver.instances = [];
	FakeWebGLRenderer.instances = [];
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

const fake = () => FakeWebGLRenderer.instances.at(-1) as FakeWebGLRenderer;

describe("GraphRenderer", () => {
	it("puts its canvas in the container, and takes it out", () => {
		const container = sizedContainer(400, 300);
		const renderer = new GraphRenderer(container);
		expect(container.contains(renderer.canvas)).toBe(true);
		renderer.dispose();
		expect(container.contains(renderer.canvas)).toBe(false);
		expect(fake().dispose).toHaveBeenCalled();
		expect(fake().forceContextLoss).toHaveBeenCalled();
	});

	it("sizes itself to the container, and again when that changes", () => {
		const container = sizedContainer(400, 300);
		const onResize = vi.fn();
		const renderer = new GraphRenderer(container, { onResize });
		expect(fake().setSize).toHaveBeenLastCalledWith(400, 300, false);
		// Only changes are announced, not the size it starts with
		expect(onResize).not.toHaveBeenCalled();
		expect([renderer.width, renderer.height]).toEqual([400, 300]);

		Object.defineProperty(container, "clientWidth", { value: 600 });
		FakeResizeObserver.instances[0].callback();
		expect(fake().setSize).toHaveBeenLastCalledWith(600, 300, false);
		expect(onResize).toHaveBeenCalledTimes(1);
		expect(onResize).toHaveBeenLastCalledWith(600, 300);

		// Nothing to do if the size has not changed
		FakeResizeObserver.instances[0].callback();
		expect(onResize).toHaveBeenCalledTimes(1);
		renderer.dispose();
		expect(FakeResizeObserver.instances[0].disconnect).toHaveBeenCalled();
	});

	it("looks at the middle of the view, with y running down the screen", () => {
		const renderer = new GraphRenderer(sizedContainer(400, 200));
		renderer.setView({ x: 10, y: 20, zoom: 2 });
		const { bottom, left, right, top } = renderer.camera;
		expect([left, right]).toEqual([-90, 110]);
		expect([top, bottom]).toEqual([-30, 70]);
		renderer.dispose();
	});

	it("draws once for any number of requests", () => {
		const renderer = new GraphRenderer(sizedContainer(400, 300));
		fake().render.mockClear();
		renderer.requestRender();
		renderer.requestRender();
		renderer.requestRender();
		vi.advanceTimersToNextFrame();
		expect(fake().render).toHaveBeenCalledTimes(1);
		vi.advanceTimersToNextFrame();
		expect(fake().render).toHaveBeenCalledTimes(1);
		renderer.dispose();
	});

	it("keeps drawing while onFrame says to, and then stops", () => {
		let frames = 0;
		const renderer = new GraphRenderer(sizedContainer(400, 300), {
			onFrame: () => ++frames < 3,
		});
		fake().render.mockClear();
		renderer.requestRender();
		for (let i = 0; i < 6; i++) {
			vi.advanceTimersToNextFrame();
		}
		expect(frames).toBe(3);
		expect(fake().render).toHaveBeenCalledTimes(3);
		renderer.dispose();
	});

	it("draws nothing at no size, or after it is disposed", () => {
		const hidden = new GraphRenderer(sizedContainer(0, 0));
		hidden.render();
		expect(fake().render).not.toHaveBeenCalled();
		hidden.dispose();

		const renderer = new GraphRenderer(sizedContainer(100, 100));
		renderer.requestRender();
		renderer.dispose();
		vi.advanceTimersToNextFrame();
		expect(fake().render).not.toHaveBeenCalled();
		renderer.requestRender();
		expect(vi.getTimerCount()).toBe(0);
		// Disposing twice is harmless
		renderer.dispose();
	});
});
