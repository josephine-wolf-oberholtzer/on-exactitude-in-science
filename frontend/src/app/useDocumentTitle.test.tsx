import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDocumentTitle } from "./useDocumentTitle";

beforeEach(() => {
	document.title = "On Exactitude in Science";
});

describe("useDocumentTitle", () => {
	it("puts a title in front of the site's", () => {
		renderHook(() => useDocumentTitle("Björk"));
		expect(document.title).toBe("Björk · On Exactitude in Science");
	});

	it("follows the title as it changes, and not stacking up", () => {
		const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
			initialProps: { title: "Björk" },
		});
		rerender({ title: "Debut" });
		expect(document.title).toBe("Debut · On Exactitude in Science");
	});

	it("puts the title back on unmount", () => {
		const { unmount } = renderHook(() => useDocumentTitle("Björk"));
		unmount();
		expect(document.title).toBe("On Exactitude in Science");
	});

	it("leaves the title alone when there is none", () => {
		const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
			initialProps: { title: undefined as string | undefined },
		});
		expect(document.title).toBe("On Exactitude in Science");
		rerender({ title: "Björk" });
		expect(document.title).toBe("Björk · On Exactitude in Science");
		rerender({ title: undefined });
		expect(document.title).toBe("On Exactitude in Science");
	});
});
