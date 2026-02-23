/**
 * The settings of the force simulation, which are the archive's, in 2D. Shared with
 * the benchmark in ``bench/``, so that it measures what the app runs.
 */
export const SETTINGS = {
	// Per tick: alpha falls from 1 to its minimum of 0.001 in about 690 ticks
	alphaDecay: 0.01,
	// Repulsion reaches no further than this, and is no stronger than at the minimum
	distanceMax: 250,
	distanceMin: 1,
	// How strongly every node but a rudder is drawn toward the middle
	gravity: 0.1,
	linkIterations: 3,
	// Repulsion by kind of node. Negative pushes apart.
	strength: { control: -0.5, rudder: -1.0, vertex: -3.0 },
	velocityDecay: 0.5,
} as const;
