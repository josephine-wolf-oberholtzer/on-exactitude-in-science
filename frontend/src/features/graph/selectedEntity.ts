import { createSelector } from "@reduxjs/toolkit";
import type { LocalityResponse } from "../../api/api";
import {
	selectGraphEdges,
	selectGraphSelection,
	selectGraphVertices,
} from "./graphSlice";
import { edgeKey } from "./simulation/input";

type Vertex = LocalityResponse["vertices"][number];
type Edge = LocalityResponse["edges"][number];

/**
 * What is selected, with what there is to say of it. An edge comes with its two
 * vertices in reading order: ``from`` is the one the edge's name is said of, as
 * in "from is a Member Of to", and ``to`` the other.
 */
export type SelectedEntity =
	| { kind: "edge"; edge: Edge; from: Vertex; to: Vertex }
	| { kind: "vertex"; vertex: Vertex };

/** Roles that end in one of these words are said of the other end: "Written By" */
const PASSIVE_LAST_WORDS = ["at", "by", "from", "on"];

/**
 * Edges that the loader makes, which are stored with what they are said of first,
 * and so read in order even when they end in one of those words: a release is
 * "Released By" an artist, and a track "Included On" a release.
 */
const SUBJECT_FIRST_NAMES = ["Included On", "Released By", "Released On"];

/**
 * Whether an edge's name is a passive role, of more than one word, the last of
 * which is "At", "By" or "On", as "Written By" or "Recorded At". Credits are stored
 * from the credited party, an artist or a company, to what it is credited on, but
 * read the other way: the release is Written By the artist. A hyphen splits words.
 */
export const isPassiveRole = (name: string): boolean => {
	if (SUBJECT_FIRST_NAMES.includes(name)) {
		return false;
	}
	const words = name.split(/[\s-]+/).filter(Boolean);
	return (
		words.length > 1 &&
		PASSIVE_LAST_WORDS.includes((words.at(-1) as string).toLowerCase())
	);
};

/**
 * The selection, looked up in the loaded graph. Null if nothing is selected, or
 * if what is selected is not in it, as after a new page loads.
 *
 * An edge is stored once, from whichever end has the lower ID, so its ``this`` and
 * ``that`` are not an order to read in. Its direction is: ``-1`` is from this to
 * that, as "an artist is a Member Of a group", and ``1`` the other way. An alias,
 * at ``0``, goes both, and is read as stored. A passive role is read the other
 * way again (see ``isPassiveRole``).
 */
export const selectSelectedEntity = createSelector(
	[selectGraphSelection, selectGraphVertices, selectGraphEdges],
	(selection, vertices, edges): SelectedEntity | null => {
		if (selection === null) {
			return null;
		}
		if (selection.kind === "vertex") {
			const vertex = vertices.find(({ id }) => id === selection.id);
			return vertex ? { kind: "vertex", vertex } : null;
		}
		const edge = edges.find(
			(candidate) => edgeKey(candidate) === selection.key,
		);
		if (!edge) {
			return null;
		}
		// Read from that to this if it goes that way, and a passive role flips that
		const reversed = (edge.direction === 1) !== isPassiveRole(edge.name);
		const [fromId, toId] = reversed
			? [edge.that_id, edge.this_id]
			: [edge.this_id, edge.that_id];
		const from = vertices.find(({ id }) => id === fromId);
		const to = vertices.find(({ id }) => id === toId);
		return from && to ? { edge, from, kind: "edge", to } : null;
	},
);
