import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderApp } from "../../test/render";

const ui = {
	loading: false,
	sidebarOpen: true,
	snackbar: { message: "", open: false },
};

// jsdom has no pointer capture. Pretend the handle has it from pointer down
// until pointer up.
let captured = new Set<number>();
const stubs = {
	hasPointerCapture: (id: number) => captured.has(id),
	releasePointerCapture: (id: number) => captured.delete(id),
	setPointerCapture: (id: number) => captured.add(id),
};
beforeEach(() => {
	captured = new Set();
	for (const [name, value] of Object.entries(stubs)) {
		Object.defineProperty(Element.prototype, name, {
			configurable: true,
			value,
		});
	}
});
afterEach(() => {
	for (const name of Object.keys(stubs)) {
		Reflect.deleteProperty(Element.prototype, name);
	}
});

const handle = () => screen.getByRole("separator", { name: "Resize sidebar" });
const width = () => Number(handle().getAttribute("aria-valuenow"));
const paper = () => handle().parentElement as HTMLElement;

const drag = (...xs: number[]) => {
	fireEvent.pointerDown(handle(), { clientX: 280, pointerId: 1 });
	for (const clientX of xs) {
		fireEvent.pointerMove(handle(), { clientX, pointerId: 1 });
	}
	fireEvent.pointerUp(handle(), { pointerId: 1 });
};

describe("sidebar resize handle", () => {
	it("starts at the default width", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		expect(width()).toBe(280);
		expect(paper()).toHaveStyle({ width: "280px" });
	});

	it("follows the pointer while dragging", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		drag(300, 420);
		expect(width()).toBe(420);
		expect(paper()).toHaveStyle({ width: "420px" });
	});

	it("ignores the pointer when not dragging", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		fireEvent.pointerMove(handle(), { clientX: 500, pointerId: 1 });
		expect(width()).toBe(280);
	});

	it("stops following once the pointer is released", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		drag(400);
		captured.clear();
		fireEvent.pointerMove(handle(), { clientX: 500, pointerId: 1 });
		expect(width()).toBe(400);
	});

	it("keeps the width within limits", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		const min = Number(handle().getAttribute("aria-valuemin"));
		const max = Number(handle().getAttribute("aria-valuemax"));
		drag(5);
		expect(width()).toBe(min);
		drag(5000);
		expect(width()).toBe(max);
	});

	it("can be resized with the arrow keys", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		handle().focus();
		await userEvent.keyboard("{ArrowRight}{ArrowRight}");
		expect(width()).toBe(312);
		await userEvent.keyboard("{ArrowLeft}");
		expect(width()).toBe(296);
		await userEvent.keyboard("{ArrowLeft>20/}");
		expect(width()).toBe(Number(handle().getAttribute("aria-valuemin")));
	});

	it("is reachable with the keyboard", async () => {
		renderApp("/", { ui });
		await screen.findByRole("main");
		expect(handle()).toHaveAttribute("tabindex", "0");
	});
});
