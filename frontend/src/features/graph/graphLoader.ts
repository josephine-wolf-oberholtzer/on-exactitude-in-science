import type { LoaderFunction } from "react-router";
import { isVertexLabelName } from "../../api/api";
import type { AppStore } from "../../app/store";
import { fetchGraph } from "./fetchGraph";
import {
	LIMITS,
	type LimitName,
	type Limits,
	parseFilters,
	parseLimits,
	parseMainReleasesOnly,
	parseOps,
	parseYears,
} from "./filters";

const notValid = () =>
	new Response("Not a valid entity.", {
		status: 400,
		statusText: "Bad Request",
	});

const leftOutDefaults = (limits: Limits): Partial<Limits> => {
	const sent: Partial<Limits> = {};
	for (const name of Object.keys(LIMITS) as LimitName[]) {
		if (limits[name] !== LIMITS[name].default) sent[name] = limits[name];
	}
	return sent;
};

const toInteger = (value: string | null | undefined): number | undefined => {
	const number = Number(value);
	return value && Number.isInteger(number) ? number : undefined;
};

/**
 * Validate the route parameters, then load the graph. Invalid parameters
 * throw a 400 without touching the API, for the route's error element.
 *
 * Serves both ``/:label/:eid`` and ``/release/:eid/track/:index``. A track is
 * only addressable through its release, so ``track`` is not accepted as a
 * label.
 */
export const graphLoader =
	(store: AppStore): LoaderFunction =>
	async ({ params, request }) => {
		const eid = toInteger(params.eid);
		const isTrack = params.index !== undefined;
		const label = isTrack ? "track" : params.label;
		const index = isTrack ? toInteger(params.index) : 0;
		if (
			eid === undefined ||
			index === undefined ||
			!isVertexLabelName(label) ||
			(label === "track" && !isTrack)
		) {
			throw notValid();
		}
		const { searchParams } = new URL(request.url);
		const page = toInteger(searchParams.get("page")) ?? 1;
		const filters = parseFilters(searchParams);
		const ops = parseOps(searchParams);
		const limits = parseLimits(searchParams);
		await store.dispatch(
			fetchGraph(
				{
					eid,
					index,
					label,
					page,
					...filters,
					// Left out for the API's defaults
					...leftOutDefaults(limits),
					// The API rejects labels it doesn't know
					labels: filters.labels.filter(isVertexLabelName),
					// Left out for the API's default, true
					main_releases_only: parseMainReleasesOnly(searchParams)
						? undefined
						: false,
					// Left out for the API's default, "or"
					formats_op: ops.formats === "and" ? "and" : undefined,
					styles_op: ops.styles === "and" ? "and" : undefined,
					years: parseYears(searchParams),
				},
				request.signal,
			),
		);
		return null;
	};
