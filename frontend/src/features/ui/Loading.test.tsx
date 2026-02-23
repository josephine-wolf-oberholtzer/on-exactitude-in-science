import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../test/render";

describe("Loading", () => {
	it("is visible while loading", async () => {
		renderApp("/", {
			ui: {
				loading: true,
				sidebarOpen: false,
				snackbar: { message: "", open: false },
			},
		});
		expect(await screen.findByLabelText("Loading")).toBeVisible();
	});

	it("is hidden otherwise", async () => {
		renderApp("/");
		await screen.findByRole("main");
		expect(screen.getByLabelText("Loading")).not.toBeVisible();
	});
});
