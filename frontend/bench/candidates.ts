import * as d3Force from "d3-force";
import { forceManyBodyNaive } from "./naiveManyBody.ts";
import type { ForceLibrary, Variant } from "./simulation.ts";

export interface Candidate {
	/** Largest simulation (in nodes) worth running it on */
	maxNodes?: number;
	name: string;
	load: () => Promise<{ library: ForceLibrary; variant: Variant }>;
}

// The simulations take a library's own node and link types, which differ in ways
// that do not matter here
const asLibrary = (module: unknown) => module as ForceLibrary;

interface WasmSimulation {
	precision: (mode: "exact" | "fast") => WasmSimulation;
	threads: (workers: number | null) => WasmSimulation;
}

export const CANDIDATES: Candidate[] = [
	{
		load: async () => ({ library: asLibrary(d3Force), variant: {} }),
		name: "d3-force",
	},
	{
		load: async () => ({
			library: asLibrary(await import("d3-force-3d")),
			variant: {
				configure: (simulation) =>
					(
						simulation as unknown as { numDimensions: (n: number) => void }
					).numDimensions(2),
			},
		}),
		name: "d3-force-3d (2D)",
	},
	{
		load: async () => ({
			library: asLibrary(d3Force),
			variant: {
				manyBody: () =>
					forceManyBodyNaive() as unknown as ReturnType<
						ForceLibrary["forceManyBody"]
					>,
			},
		}),
		maxNodes: 3500,
		name: "naive O(n²)",
	},
	{
		load: async () => {
			const { forceManyBodyReuse } = await import("d3-force-reuse");
			return {
				library: asLibrary(d3Force),
				variant: { manyBody: () => forceManyBodyReuse() },
			};
		},
		name: "d3-force-reuse",
	},
	...[
		["exact", 0, "wasm exact, 1 thread"],
		["fast", 0, "wasm fast, 1 thread"],
		["exact", null, "wasm exact, threads"],
		["fast", null, "wasm fast, threads"],
	].map(
		([mode, workers, name]): Candidate => ({
			load: async () => ({
				library: asLibrary(await import("d3-force-wasm")),
				variant: {
					configure: (simulation) => {
						const wasm = simulation as unknown as WasmSimulation;
						wasm.precision(mode as "exact" | "fast");
						wasm.threads(workers as number | null);
					},
				},
			}),
			name: name as string,
		}),
	),
];
