import { type LoaderFunction, redirect } from "react-router";
import { isVertexLabelName } from "../../api/api";
import type { AppStore } from "../../app/store";
import { entityPath } from "../graph/entityPath";
import { filtersSearch, parseMainReleasesOnly } from "../graph/filters";
import { fetchRandom } from "./fetchRandom";

/**
 * Ask the backend for a random entity, optionally of the ``:label`` in the
 * URL, and redirect to it. Serves both ``/random`` and ``/random/:label``.
 *
 * Filters in the query string are passed on to the entity: they shape its
 * neighbors, not which entity is picked. The exception is "Main releases
 * only", which also keeps non-main releases and tracks from being picked. An unknown label throws a 400
 * without touching the API. If the request fails the snackbar says why, and
 * the route's element stays on screen.
 */
export const randomLoader =
	(store: AppStore): LoaderFunction =>
	async ({ params, request }) => {
		const { label } = params;
		if (label !== undefined && !isVertexLabelName(label)) {
			throw new Response("Not a valid entity.", {
				status: 400,
				statusText: "Bad Request",
			});
		}
		const searchParams = new URL(request.url).searchParams;
		const entity = await store.dispatch(
			fetchRandom(
				{
					label,
					// Left out for the API's default, true
					main_releases_only: parseMainReleasesOnly(searchParams)
						? undefined
						: false,
				},
				request.signal,
			),
		);
		if (!entity) return null;
		const search = filtersSearch(searchParams);
		return redirect(`${entityPath(entity)}${search}`);
	};
