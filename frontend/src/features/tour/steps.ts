import type { PopperPlacementType } from "@mui/material/Popper";
import type { AppDispatch } from "../../app/store";
import { select, selectGraphCenter } from "../graph/graphSlice";

/**
 * What a step points at: an element of the page that has a ``data-tour`` of
 * this name, or a vertex of the graph, which is drawn on a canvas and so is
 * not an element: the graph's center, whatever it is, or one by its ID.
 */
export type TourTarget =
	{ center: true } | { selector: string } | { vertex: string };

export interface TourStep {
	/** One string, or an array with one string per paragraph. */
	body: string | string[];
	/** Run on arriving at the step, for whatever the step needs to be on the page */
	before?: (dispatch: AppDispatch) => void;
	id: string;
	/** The ``tour`` name of a sidebar section to hold open during the step */
	open?: string;
	placement?: PopperPlacementType;
	/** Whether the sidebar is open at this step. Left as it is if left out. */
	sidebar?: boolean;
	/**
	 * Without one, or if it is not on the page, the step is a card in the middle
	 * of the page, so the step has to make sense without it
	 */
	target?: TourTarget;
	title: string;
}

/**
 * The steps of the tour, in order. It runs on whatever graph is on the page, so
 * the steps point at the center of the graph, and not at any entity in
 * particular.
 */
export const STEPS: readonly TourStep[] = [
	{
		body: [
			"Each shape is an entity on Discogs: an artist, release, master, track or company.",
			"Lines between shapes are the relationships that join them.",
			"Shapes with “rings” have children: bands and band members, albums and songs, companies and their subsidiaries.",
			"Drag the graph to pan, scroll it to zoom in or out.",
			"A “+” on a shape means it has more neighbors than are shown.",
			"The colors indicate distance from the center (red) to the most distant (blue).",
		],
		id: "graph",
		sidebar: false,
		title: "The graph",
	},
	{
		body: [
			"Hover over a vertex to light it up and then click it to select it.",
			"Double-click a vertex to make it the center of a new subgraph",
		],
		id: "vertex",
		placement: "right",
		sidebar: false,
		target: { center: true },
		title: "A vertex",
	},
	{
		body: [
			"Search by name for an artist, company, release, master, or track.",
			"The year, release and track position beside a result help tell similar names apart.",
			"Use the “Type” drop-down to search specific kinds of entities only.",
		],
		id: "search",
		placement: "bottom",
		sidebar: false,
		target: { selector: "search" },
		title: "Search",
	},
	{
		body: [
			"Jump to a random entity.",
			"Pick a type first, with the selector beside it, to stay among artists, releases or whichever you like.",
		],
		id: "random",
		placement: "bottom",
		sidebar: false,
		target: { selector: "random" },
		title: "Random",
	},
	{
		before: (dispatch) =>
			dispatch((_, getState) => {
				const center = selectGraphCenter(getState());
				if (center) {
					dispatch(select({ id: center.id, kind: "vertex", pinned: false }));
				}
			}),
		body: [
			"The selected vertex is described here: its vertex label and name, and (optionally) its artists, release year and title, and track position.",
			"Click it to open its page on Discogs.",
		],
		id: "caption",
		placement: "top",
		sidebar: false,
		target: { selector: "caption" },
		title: "The selection",
	},
	{
		body: [
			"A release or master that has videos on Discogs gets a play icon beside its name in the selection.",
			"Click it to open a playlist that stays on the page as you move around, until you close it or open another. Select a release or master to find one.",
		],
		id: "videos",
		placement: "top",
		sidebar: false,
		target: { selector: "videos" },
		title: "Videos",
	},
	{
		body: "Toggle the sidebar open or closed to expose a variety of filters for narrowing the graph down.",
		id: "menu",
		placement: "bottom-start",
		sidebar: false,
		target: { selector: "menu" },
		title: "The sidebar",
	},
	{
		body: "On by default, this leaves out releases and tracks that are not main releases, such as reissues, which makes for a much smaller graph.",
		id: "main-releases",
		placement: "right",
		sidebar: true,
		target: { selector: "main-releases" },
		title: "Main releases only",
	},
	{
		body: [
			"Countries, formats, genres, labels, roles and styles each list the values in the graph, with a count of their occurances in the current graph.",
			"Click a value to keep only those entities that have it.",
			"A star marks the center's values, and formats and styles can match any or all of the values you pick.",
			"Hover over a filter chip to light up matching entities in the current graph.",
		],
		id: "filters",
		open: "filter-genres",
		placement: "right",
		sidebar: true,
		target: { selector: "filter-genres" },
		title: "Filters",
	},
	{
		body: [
			"Keep only those releases and tracks from a range of years.",
			"Either end can be left empty.",
		],
		id: "years",
		open: "years",
		placement: "right",
		sidebar: true,
		target: { selector: "years" },
		title: "Years",
	},
	{
		body: [
			"Choose how much of the graph to load: the maximum vertices graph-wide, the maximum neighbors of the center vertex, and the maximum neighbors of every other vertex.",
			"A slider only applies when you let go.",
		],
		id: "graph-limits",
		open: "graph-limits",
		placement: "right",
		sidebar: true,
		target: { selector: "graph-limits" },
		title: "Graph size",
	},
	{
		body: [
			"When the center has more neighbors than fit at once, numbered pages appear at the top of the graph.",
			"Use them to move between the pages of neighbors.",
		],
		id: "pagination",
		placement: "bottom",
		sidebar: false,
		target: { selector: "pagination" },
		title: "Pages",
	},
	{
		body: [
			"The story this site is named for, and its credits.",
			"The question mark beside it starts this tutorial again.",
		],
		id: "about",
		placement: "bottom-end",
		sidebar: false,
		target: { selector: "about" },
		title: "About",
	},
];
