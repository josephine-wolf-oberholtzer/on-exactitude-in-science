import type { GraphController } from "./GraphController";

let active: GraphController | null = null;

/**
 * The graph on the page, for whatever outside the canvas needs to know where
 * something in it is drawn, such as the tour. The canvas says which it is, and
 * says so again when it goes.
 */
export const setViewport = (controller: GraphController | null): void => {
	active = controller;
};

/**
 * Where a vertex is drawn, in the page's pixels, or ``undefined`` if there is
 * no graph or it has no such vertex.
 */
export const vertexBox = (
	id: string,
): ReturnType<GraphController["vertexBox"]> => active?.vertexBox(id);
