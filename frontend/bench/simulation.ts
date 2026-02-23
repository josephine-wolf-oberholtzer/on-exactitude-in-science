import { SETTINGS } from "../src/features/graph/simulation/settings.ts";
import type { SimGraph, SimLink, SimNode } from "./graph.ts";

/** The parts of d3-force's API that the benchmark uses, which its replacements share. */
export interface ForceLibrary {
	forceCenter: () => unknown;
	forceLink: () => Link;
	forceManyBody: () => ManyBody;
	forceSimulation: (nodes: SimNode[]) => Simulation;
	forceX: () => Axis;
	forceY: () => Axis;
}

export interface ManyBody {
	distanceMax: (value: number) => ManyBody;
	distanceMin: (value: number) => ManyBody;
	strength: (value: (node: SimNode) => number) => ManyBody;
}

interface Link {
	distance: (value: (link: LinkWithNodes) => number) => Link;
	id: (value: (node: SimNode) => string) => Link;
	iterations: (value: number) => Link;
	links: (value: SimLink[]) => Link;
}

interface Axis {
	strength: (value: (node: SimNode) => number) => Axis;
}

interface LinkWithNodes {
	source: SimNode;
	target: SimNode;
}

export interface Simulation {
	alpha: (value?: number) => Simulation & number;
	alphaDecay: (value: number) => Simulation;
	alphaMin: () => number;
	force: (name: string, force: unknown) => Simulation;
	nodes: () => SimNode[];
	stop: () => Simulation;
	tick: (iterations?: number) => Simulation;
	velocityDecay: (value: number) => Simulation;
}

export type { SETTINGS };

export interface Variant {
	/** Another many-body force in place of the library's own */
	manyBody?: () => ManyBody;
	/** Anything else to set on the simulation, such as a dimension count or a mode */
	configure?: (simulation: Simulation) => void;
}

/**
 * A stopped simulation of the graph, with its forces set as the archive had them
 * but in 2D: many-body repulsion by kind of node, links the length of their
 * ends' radii, gravity toward the middle (none on rudders), and centering.
 */
export const createSimulation = (
	library: ForceLibrary,
	graph: SimGraph,
	variant: Variant = {},
): Simulation => {
	const manyBody = (variant.manyBody?.() ?? library.forceManyBody())
		.distanceMax(SETTINGS.distanceMax)
		.distanceMin(SETTINGS.distanceMin)
		.strength((node) => SETTINGS.strength[node.kind]);
	const gravity = (node: SimNode) =>
		node.kind === "rudder" ? 0 : SETTINGS.gravity;
	const simulation = library
		.forceSimulation(graph.nodes)
		.stop()
		.alpha(1)
		.alphaDecay(SETTINGS.alphaDecay)
		.velocityDecay(SETTINGS.velocityDecay);
	variant.configure?.(simulation);
	simulation
		.force("charge", manyBody)
		.force(
			"links",
			library
				.forceLink()
				.id((node) => node.id)
				.distance(
					(link) => (link.source.radius || 1) + (link.target.radius || 1),
				)
				.iterations(SETTINGS.linkIterations)
				.links(graph.links),
		)
		.force("x", library.forceX().strength(gravity))
		.force("y", library.forceY().strength(gravity))
		.force("centering", library.forceCenter());
	return simulation;
};
