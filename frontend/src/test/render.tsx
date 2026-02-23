import { render, waitFor } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect } from "vitest";
import { Providers } from "../app/Providers";
import { createRoutes } from "../app/routes";
import { type RootState, setupStore } from "../app/store";

/**
 * Render the whole app at a URL, with a fresh store.
 */
export const renderApp = (url: string, preloadedState?: Partial<RootState>) => {
	const store = setupStore(preloadedState);
	const router = createMemoryRouter(createRoutes(store), {
		initialEntries: [url],
	});
	const result = render(
		<Providers store={store}>
			<RouterProvider router={router} />
		</Providers>,
	);
	return { ...result, router, store };
};

export const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json" },
		status,
	});

/** Wait for the tab's title to be a name, in front of the site's */
export const findTitle = (name: string) =>
	waitFor(() =>
		expect(document.title).toBe(`${name} · On Exactitude in Science`),
	);
