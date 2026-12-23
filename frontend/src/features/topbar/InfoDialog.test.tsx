import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findTitle, jsonResponse, renderApp } from "../../test/render";

afterEach(() => vi.restoreAllMocks());

const open = async () => {
	vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
		jsonResponse({
			countries: [],
			edge_counts: {},
			edges: [],
			formats: [],
			genres: [],
			id: "a42",
			pagination: { page: 1, page_count: 1, page_size: 49, total: 0 },
			styles: [],
			vertices: [
				{ distance: 0, eid: 42, id: "a42", label: "artist", name: "Björk" },
			],
		}),
	);
	renderApp("/artist/42");
	await findTitle("Björk");
};

describe("InfoDialog", () => {
	it("is closed until the info icon is clicked, which is after the random icon", async () => {
		await open();
		expect(screen.queryByRole("dialog")).toBeNull();
		const random = screen.getByRole("button", { name: "Random" });
		const info = screen.getByRole("button", { name: "About" });
		expect(
			random.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("opens a modal titled About, with the story's title in it", async () => {
		await open();
		await userEvent.click(screen.getByRole("button", { name: "About" }));
		const dialog = await screen.findByRole("dialog", { name: "About" });
		expect(within(dialog).getByText("On Exactitude in Science")).toBeVisible();
		expect(within(dialog).getByRole("button", { name: "Close" })).toBeVisible();
	});

	it("links to the Ko-fi page, after the link to the designer's site", async () => {
		await open();
		await userEvent.click(screen.getByRole("button", { name: "About" }));
		const dialog = await screen.findByRole("dialog", { name: "About" });
		const site = within(dialog).getByRole("link", {
			name: "Joséphine Wolf Oberholtzer",
		});
		const tip = within(dialog).getByRole("link", {
			name: "Throw her some bones on Ko-fi",
		});
		expect(tip).toHaveAttribute("href", "https://ko-fi.com/josephinexoxo");
		expect(tip).toHaveAttribute("target", "_blank");
		expect(
			site.compareDocumentPosition(tip) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("closes with the button, and with Escape", async () => {
		await open();
		await userEvent.click(screen.getByRole("button", { name: "About" }));
		await userEvent.click(
			within(await screen.findByRole("dialog")).getByRole("button", {
				name: "Close",
			}),
		);
		await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await userEvent.click(screen.getByRole("button", { name: "About" }));
		await screen.findByRole("dialog");
		await userEvent.keyboard("{Escape}");
		await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});
});
