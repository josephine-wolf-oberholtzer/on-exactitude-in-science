import type { SimNode } from "./graph.ts";

type Strength = (node: SimNode) => number;

/**
 * An O(n²) many-body force in 2D: every node pushes on every other, as in the
 * archive's ``forceManyBodyNaive``. The control for what the quadtree-based
 * forces save, and for how far they stray from the exact sum.
 */
export const forceManyBodyNaive = () => {
	let nodes: SimNode[] = [];
	let strengths = new Float64Array(0);
	let strength: Strength = () => -30;
	let distanceMin2 = 1;
	let distanceMax2 = Number.POSITIVE_INFINITY;
	let random: () => number = Math.random;

	const jiggle = () => (random() - 0.5) * 1e-6;

	const force = (alpha: number) => {
		const count = nodes.length;
		for (let i = 0; i < count; i++) {
			const node = nodes[i];
			const x = node.x ?? 0;
			const y = node.y ?? 0;
			let vx = 0;
			let vy = 0;
			for (let j = 0; j < count; j++) {
				if (i === j) {
					continue;
				}
				const other = nodes[j];
				let dx = (other.x ?? 0) - x;
				let dy = (other.y ?? 0) - y;
				let l = dx * dx + dy * dy;
				if (l >= distanceMax2) {
					continue;
				}
				if (dx === 0) {
					dx = jiggle();
					l += dx * dx;
				}
				if (dy === 0) {
					dy = jiggle();
					l += dy * dy;
				}
				if (l < distanceMin2) {
					l = Math.sqrt(distanceMin2 * l);
				}
				const k = (strengths[j] * alpha) / l;
				vx += dx * k;
				vy += dy * k;
			}
			node.vx = (node.vx ?? 0) + vx;
			node.vy = (node.vy ?? 0) + vy;
		}
	};

	const initialize = () => {
		strengths = new Float64Array(nodes.length);
		nodes.forEach((node, i) => {
			strengths[i] = strength(node);
		});
	};

	force.initialize = (newNodes: SimNode[], newRandom?: () => number) => {
		nodes = newNodes;
		random = newRandom ?? Math.random;
		initialize();
	};
	force.strength = (value: Strength) => {
		strength = value;
		initialize();
		return force;
	};
	force.distanceMin = (value: number) => {
		distanceMin2 = value * value;
		return force;
	};
	force.distanceMax = (value: number) => {
		distanceMax2 = value * value;
		return force;
	};
	return force;
};
