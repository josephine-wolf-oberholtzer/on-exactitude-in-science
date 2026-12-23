import { afterEach, describe, expect, it, vi } from "vitest";
import { setupStore } from "../../app/store";
import { jsonResponse } from "../../test/render";
import { fetchGraph } from "./fetchGraph";

afterEach(() => vi.restoreAllMocks());

describe("fetchGraph", () => {
	it("clears loading and changes nothing when aborted", async () => {
		vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));
		const store = setupStore();
		const controller = new AbortController();
		const done = store.dispatch(
			fetchGraph({ eid: 42, label: "artist" }, controller.signal),
		);
		expect(store.getState().ui.loading).toBe(true);
		controller.abort();
		// Cleared synchronously, before a superseding request could start
		expect(store.getState().ui.loading).toBe(false);
		await done;
		expect(store.getState().graph.id).toBeNull();
		expect(store.getState().ui.snackbar.open).toBe(false);
	});

	it("does nothing if the signal is already aborted", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		const store = setupStore();
		await store.dispatch(
			fetchGraph({ eid: 42, label: "artist" }, AbortSignal.abort()),
		);
		expect(fetch).not.toHaveBeenCalled();
		expect(store.getState().ui.loading).toBe(false);
	});

	it("falls back to a generic message for a failure without detail", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
			jsonResponse({}, 500),
		);
		const store = setupStore();
		await store.dispatch(fetchGraph({ eid: 42, label: "artist" }));
		expect(store.getState().ui.snackbar).toEqual({
			message: "Could not load this entity.",
			open: true,
		});
	});
});
