// Run with: node bench/run.ts [--scenarios a,b|all] [--candidates substring,...]
//                             [--repeats 3] [--ticks 688]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { CANDIDATES } from "./candidates.ts";
import {
	buildGraph,
	type Locality,
	loadFixtures,
	merge,
	type SimGraph,
} from "./graph.ts";
import { hasFiniteLayout, measure, type Quality } from "./metrics.ts";
import { createSimulation } from "./simulation.ts";

const { values } = parseArgs({
	options: {
		candidates: { type: "string" },
		repeats: { default: "3", type: "string" },
		scenarios: { default: "default", type: "string" },
		ticks: { default: "688", type: "string" },
	},
});
const REPEATS = Number(values.repeats);
// Enough ticks for alpha to fall from 1 to 0.001 at a decay of 0.01: a full cooldown
const TICKS = Number(values.ticks);

const fixtures = loadFixtures();
const bySize = fixtures.map(([, locality]) => locality);
const scenarios: Record<string, () => Locality> = {};
for (const [name, locality] of fixtures) {
	scenarios[`real:${name}`] = () => locality;
}
scenarios.x2 = () => merge(bySize.slice(0, 2));
scenarios.x4 = () => merge(bySize.slice(0, 4));
const DEFAULT_SCENARIOS = [
	`real:${fixtures[0][0]}`,
	`real:${fixtures[fixtures.length - 1][0]}`,
	"x2",
	"x4",
];
const scenarioNames =
	values.scenarios === "all"
		? Object.keys(scenarios)
		: values.scenarios === "default"
			? DEFAULT_SCENARIOS
			: values.scenarios.split(",");
const wanted = values.candidates?.split(",");
const candidates = CANDIDATES.filter(
	(candidate) =>
		!wanted || wanted.some((word) => candidate.name.includes(word)),
);

const median = (numbers: number[]) => {
	const sorted = [...numbers].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
};
const percentile = (numbers: number[], p: number) => {
	const sorted = [...numbers].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};

interface Result {
	candidate: string;
	error?: string;
	msPerTickMedian?: number;
	msPerTickP95?: number;
	nodes: number;
	quality?: Quality;
	scenario: string;
	totalMs?: number;
	vertices: number;
	links: number;
	/** Workers a threaded library used on the last tick of the last run */
	workers?: number;
}

// A real graph ticks once per animation frame, which gives the event loop a turn
// between ticks. A threaded library needs it to bring its workers up, so every
// candidate gets one, outside the timing.
const yieldToEventLoop = () =>
	new Promise<void>((resolve) => setTimeout(resolve, 0));

const results: Result[] = [];
const out = join(import.meta.dirname, "out");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, ".gitignore"), "*\n");

const row = (cells: (string | number)[], widths: number[]) =>
	cells
		.map((cell, i) =>
			i === 0
				? String(cell).padEnd(widths[i])
				: String(cell).padStart(widths[i]),
		)
		.join("  ");
const WIDTHS = [22, 7, 9, 9, 9, 8, 8, 9];
console.log(
	`${TICKS} ticks per run, ${REPEATS} measured runs after 1 warm-up, Node ${process.version}\n`,
);

for (const scenario of scenarioNames) {
	const locality = scenarios[scenario]();
	const probe = buildGraph(locality);
	console.log(
		`\n## ${scenario}: ${probe.vertexIds.length} vertices, ${probe.edges.length} edges, ${probe.nodes.length} simulation nodes, ${probe.links.length} links`,
	);
	console.log(
		row(
			[
				"candidate",
				"threads",
				"ms/tick",
				"p95",
				"total s",
				"stress",
				"edgeCV",
				"overlaps",
			],
			WIDTHS,
		),
	);
	for (const candidate of candidates) {
		const base: Result = {
			candidate: candidate.name,
			links: probe.links.length,
			nodes: probe.nodes.length,
			scenario,
			vertices: probe.vertexIds.length,
		};
		if (
			candidate.maxNodes !== undefined &&
			probe.nodes.length > candidate.maxNodes
		) {
			console.log(
				row(
					[candidate.name, "", "skipped (too large)", "", "", "", "", ""],
					WIDTHS,
				),
			);
			continue;
		}
		try {
			const { library, variant } = await candidate.load();
			const tickTimes: number[] = [];
			const totals: number[] = [];
			let graph: SimGraph = probe;
			let workers: number | undefined;
			for (let run = 0; run <= REPEATS; run++) {
				graph = buildGraph(locality);
				const simulation = createSimulation(library, graph, variant);
				const times: number[] = [];
				for (let tick = 0; tick < TICKS; tick++) {
					const start = performance.now();
					simulation.tick();
					times.push(performance.now() - start);
					await yieldToEventLoop();
				}
				const used = (
					simulation as unknown as { threads?: () => number }
				).threads?.();
				if (used !== undefined) {
					workers = used;
				}
				if (!hasFiniteLayout(graph.nodes)) {
					throw new Error("layout has non-finite positions");
				}
				if (run > 0) {
					tickTimes.push(...times);
					totals.push(times.reduce((sum, time) => sum + time, 0));
				}
			}
			const quality = measure(graph);
			const result: Result = {
				...base,
				msPerTickMedian: median(tickTimes),
				msPerTickP95: percentile(tickTimes, 0.95),
				quality,
				totalMs: median(totals),
				workers,
			};
			results.push(result);
			console.log(
				row(
					[
						candidate.name,
						result.workers ? `${result.workers}w` : "",
						result.msPerTickMedian?.toFixed(2) ?? "",
						result.msPerTickP95?.toFixed(2) ?? "",
						((result.totalMs ?? 0) / 1000).toFixed(2),
						quality.stress.toFixed(4),
						quality.edgeLengthCV.toFixed(3),
						quality.overlaps,
					],
					WIDTHS,
				),
			);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			results.push({ ...base, error: message });
			console.log(
				row(
					[
						candidate.name,
						"",
						`ERROR: ${message}`.slice(0, 60),
						"",
						"",
						"",
						"",
						"",
					],
					WIDTHS,
				),
			);
		}
	}
	writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
}
// Worker threads from the wasm library must not keep the process alive, but be sure
process.exit(0);
