/**
 * What is selected in the graph: a vertex, by its ID, or an edge, by its key (see
 * ``edgeKey``), as the API gives edges no ID.
 *
 * A selected vertex is pinned, unless ``pinned`` is false, as when it is selected
 * for a locality's sake rather than by a click.
 */
export type GraphSelection =
	| { kind: "edge"; key: string }
	| { kind: "vertex"; id: string; pinned?: boolean };
