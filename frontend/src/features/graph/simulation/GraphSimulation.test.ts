// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	GraphSimulation,
	type SimulationEdge,
	type SimulationVertex,
} from "./GraphSimulation";
import { edgeKey, toSimulationEdge, toSimulationVertex } from "./input";

const vertex = (
	id: string,
	childCount = 0,
	distance = 0,
): SimulationVertex => ({
	childCount,
	distance,
	id,
	name: id,
});
const edge = (
	source: string,
	target: string,
	name = "Member Of",
	alias = false,
): SimulationEdge => ({
	alias,
	key: `${source}|${target}|1|${name}`,
	source,
	target,
});

const settle = (simulation: GraphSimulation) => {
	let guard = 2000;
	while (simulation.tick() && guard-- > 0);
};

const position = (
	simulation: GraphSimulation,
	id: string,
): [number, number] => {
	const i = simulation.layout.vertexIndex.get(id) as number;
	return [
		simulation.layout.vertices[2 * i],
		simulation.layout.vertices[2 * i + 1],
	];
};

const star = (count: number) => {
	const vertices = [vertex("a0", count)];
	const edges: SimulationEdge[] = [];
	for (let i = 1; i <= count; i++) {
		vertices.push(vertex(`a${i}`));
		edges.push(edge("a0", `a${i}`));
	}
	return { edges, vertices };
};

describe("GraphSimulation", () => {
	it("lays out a buffer entry for each vertex, rudder and edge, an alias included", () => {
		const simulation = new GraphSimulation();
		simulation.setGraph(
			[vertex("a1", 3), vertex("a2"), vertex("a3")],
			[edge("a1", "a2"), edge("a2", "a3", "Alias Of", true)],
		);
		const { controls, edges, radii, rudders, vertices } = simulation.layout;
		expect(vertices.length).toBe(6);
		expect(rudders.length).toBe(6);
		expect(controls.length).toBe(4);
		expect(radii[0]).toBeCloseTo(2);
		expect(edges.map((e) => e.control)).toEqual([0, 1]);
		expect(edges.map((e) => e.alias)).toEqual([false, true]);
		simulation.dispose();
	});

	it("simulates the control point of an alias like any other, so that edges keep clear of it", () => {
		const aliased = new GraphSimulation();
		const plain = new GraphSimulation();
		const vertices = [vertex("a1"), vertex("a2"), vertex("a3")];
		const others = [edge("a1", "a2"), edge("a1", "a3")];
		aliased.setGraph(vertices, [...others, edge("a2", "a3", "Alias Of", true)]);
		plain.setGraph(vertices, [...others, edge("a2", "a3")]);
		for (let i = 0; i < 100; i++) {
			aliased.tick();
			plain.tick();
		}
		// The same graph in every way the simulation can tell
		expect(Array.from(aliased.layout.vertices)).toEqual(
			Array.from(plain.layout.vertices),
		);
		expect(Array.from(aliased.layout.controls)).toEqual(
			Array.from(plain.layout.controls),
		);
		const [x, y] = aliased.layout.controls.slice(4, 6);
		const [x1, y1, x2, y2] = [
			...aliased.layout.vertices.slice(2, 4),
			...aliased.layout.vertices.slice(4, 6),
		];
		// Its control point is held near the middle of its vertices, by its links
		expect(Math.hypot(x - (x1 + x2) / 2, y - (y1 + y2) / 2)).toBeLessThan(
			Math.hypot(x1 - x2, y1 - y2) * 2,
		);
		aliased.dispose();
		plain.dispose();
	});

	it("lays out each vertex's child count and distance beside its position", () => {
		const simulation = new GraphSimulation();
		simulation.setGraph(
			[vertex("a1", 3, 0), vertex("a2", 0, 2)],
			[edge("a1", "a2")],
		);
		expect(Array.from(simulation.layout.childCounts)).toEqual([3, 0]);
		expect(Array.from(simulation.layout.distances)).toEqual([0, 2]);
		simulation.dispose();
	});

	it("ignores edges to vertices that are not there", () => {
		const simulation = new GraphSimulation();
		simulation.setGraph([vertex("a1")], [edge("a1", "a2")]);
		expect(simulation.layout.edges).toEqual([]);
		simulation.dispose();
	});

	it("gives edges between the same pair their own control points", () => {
		const simulation = new GraphSimulation();
		simulation.setGraph(
			[vertex("a1"), vertex("a2")],
			[edge("a1", "a2", "Member Of"), edge("a1", "a2", "Plays With")],
		);
		settle(simulation);
		const { controls } = simulation.layout;
		expect(controls.length).toBe(4);
		expect(
			Math.hypot(controls[0] - controls[2], controls[1] - controls[3]),
		).toBeGreaterThan(0.5);
		simulation.dispose();
	});

	it("settles, and reheats", () => {
		const simulation = new GraphSimulation();
		const { edges, vertices } = star(5);
		simulation.setGraph(vertices, edges);
		expect(simulation.settled).toBe(false);
		settle(simulation);
		expect(simulation.settled).toBe(true);
		expect(simulation.tick()).toBe(false);
		const ticks = simulation.tickCount;
		simulation.reheat();
		expect(simulation.tick()).toBe(true);
		expect(simulation.tickCount).toBe(ticks + 1);
		simulation.dispose();
	});

	it("keeps every position finite", () => {
		const simulation = new GraphSimulation();
		const { edges, vertices } = star(30);
		simulation.setGraph(vertices, edges);
		settle(simulation);
		const { controls, rudders, vertices: positions } = simulation.layout;
		for (const buffer of [controls, rudders, positions]) {
			expect(buffer.every(Number.isFinite)).toBe(true);
		}
		simulation.dispose();
	});

	it("puts a rudder on the side of a leaf that is away from its neighbors", () => {
		const simulation = new GraphSimulation();
		const { edges, vertices } = star(6);
		simulation.setGraph(vertices, edges);
		settle(simulation);
		const [cx, cy] = position(simulation, "a0");
		let outward = 0;
		for (let i = 1; i <= 6; i++) {
			const index = simulation.layout.vertexIndex.get(`a${i}`) as number;
			const [x, y] = position(simulation, `a${i}`);
			const rx = simulation.layout.rudders[2 * index] - x;
			const ry = simulation.layout.rudders[2 * index + 1] - y;
			if (rx * (x - cx) + ry * (y - cy) > 0) {
				outward += 1;
			}
		}
		expect(outward).toBe(6);
		simulation.dispose();
	});

	it("is deterministic", () => {
		const run = () => {
			const simulation = new GraphSimulation();
			const { edges, vertices } = star(12);
			simulation.setGraph(vertices, edges);
			for (let i = 0; i < 50; i++) {
				simulation.tick();
			}
			const positions = Array.from(simulation.layout.vertices);
			simulation.dispose();
			return positions;
		};
		expect(run()).toEqual(run());
	});

	describe("setGraph", () => {
		it("reports what entered and what exited", () => {
			const simulation = new GraphSimulation();
			const first = simulation.setGraph(
				[vertex("a1"), vertex("a2")],
				[edge("a1", "a2")],
			);
			expect(first.vertices).toEqual({ entered: ["a1", "a2"], exited: [] });
			expect(first.edges.entered).toEqual(["a1|a2|1|Member Of"]);
			const withAlias = simulation.setGraph(
				[vertex("a1"), vertex("a2")],
				[edge("a1", "a2"), edge("a1", "a2", "Alias Of", true)],
			);
			expect(withAlias.edges.entered).toEqual(["a1|a2|1|Alias Of"]);
			const without = simulation.setGraph(
				[vertex("a1"), vertex("a2")],
				[edge("a1", "a2")],
			);
			expect(without.edges.exited).toEqual(["a1|a2|1|Alias Of"]);
			simulation.setGraph([vertex("a1"), vertex("a2")], [edge("a1", "a2")]);
			const second = simulation.setGraph(
				[vertex("a2"), vertex("a3")],
				[edge("a2", "a3")],
			);
			expect(second.vertices).toEqual({ entered: ["a3"], exited: ["a1"] });
			expect(second.edges).toEqual({
				entered: ["a2|a3|1|Member Of"],
				exited: ["a1|a2|1|Member Of"],
			});
			simulation.dispose();
		});

		it("keeps survivors where they were, and starts newcomers beside a neighbor", () => {
			const simulation = new GraphSimulation();
			const { edges, vertices } = star(4);
			simulation.setGraph(vertices, edges);
			settle(simulation);
			const before = position(simulation, "a1");
			simulation.setGraph(
				[...vertices, vertex("a9")],
				[...edges, edge("a1", "a9")],
			);
			expect(position(simulation, "a1")).toEqual(before);
			const [x, y] = position(simulation, "a9");
			expect(Math.hypot(x - before[0], y - before[1])).toBeLessThan(5);
			expect(simulation.settled).toBe(false);
			simulation.dispose();
		});

		it("makes a new layout each time", () => {
			const simulation = new GraphSimulation();
			simulation.setGraph([vertex("a1")], []);
			const first = simulation.layout;
			simulation.setGraph([vertex("a1"), vertex("a2")], []);
			expect(simulation.layout).not.toBe(first);
			expect(first.vertices.length).toBe(2);
			simulation.dispose();
		});

		it("can be emptied", () => {
			const simulation = new GraphSimulation();
			simulation.setGraph([vertex("a1")], []);
			simulation.setGraph([], []);
			expect(simulation.layout.vertices.length).toBe(0);
			expect(() => simulation.tick()).not.toThrow();
			simulation.dispose();
		});
	});

	describe("pinning", () => {
		it("holds a vertex in place until it is freed", () => {
			const simulation = new GraphSimulation();
			const { edges, vertices } = star(4);
			simulation.setGraph(vertices, edges);
			expect(simulation.pin("a1", 100, -50)).toBe(true);
			for (let i = 0; i < 20; i++) {
				simulation.tick();
			}
			expect(position(simulation, "a1")).toEqual([100, -50]);
			expect(simulation.unpin("a1")).toBe(true);
			simulation.reheat();
			for (let i = 0; i < 20; i++) {
				simulation.tick();
			}
			expect(position(simulation, "a1")).not.toEqual([100, -50]);
			simulation.dispose();
		});

		it("refuses what is not a vertex", () => {
			const simulation = new GraphSimulation();
			simulation.setGraph([vertex("a1")], []);
			expect(simulation.pin("a1-rudder", 0, 0)).toBe(false);
			expect(simulation.pin("nope", 0, 0)).toBe(false);
			expect(simulation.unpin("nope")).toBe(false);
			simulation.dispose();
		});
	});
});

describe("input", () => {
	it("keys edges by their ends, direction and name", () => {
		expect(
			edgeKey({
				direction: 1,
				name: "Member Of",
				that_id: "a2",
				this_id: "a1",
			}),
		).toBe("a1|a2|1|Member Of");
	});

	it("marks aliases, and reads a missing child count as none", () => {
		expect(
			toSimulationEdge({
				direction: 0,
				name: "Alias Of",
				that_id: "a2",
				this_id: "a1",
			}),
		).toMatchObject({ alias: true, source: "a1", target: "a2" });
		expect(
			toSimulationEdge({
				direction: 1,
				name: "Member Of",
				that_id: "a2",
				this_id: "a1",
			}).alias,
		).toBe(false);
		expect(
			toSimulationVertex({
				child_count: null,
				distance: 0,
				id: "a1",
				name: "x",
			} as never),
		).toEqual({
			childCount: 0,
			distance: 0,
			hasMore: false,
			hasVideos: false,
			id: "a1",
			name: "x",
			shape: 0,
		});
		expect(
			toSimulationVertex({
				distance: 0,
				eid: 1,
				has_more: true,
				id: "a1",
				label: "artist",
				name: "x",
			} as never).hasMore,
		).toBe(true);
	});
});
