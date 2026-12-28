import {
	type InstancedBufferAttribute,
	OrthographicCamera,
	Scene,
} from "three";
import { describe, expect, it } from "vitest";
import { fakeCanvasFactory } from "../../../test/fakeCanvas";
import type { Layout } from "../simulation/GraphSimulation";
import { LabelLayer, MIN_ICON_PIXELS, MORE_MARK } from "./LabelLayer";
import { ICON_GLYPH, LABEL_HEIGHT, LabelAtlas } from "./labels/LabelAtlas";
import {
	FADE_FRAMES,
	MIN_LABEL_OPACITY,
	RELAYOUT_FRAMES,
} from "./labels/settings";
import { labelReach } from "./VertexLayer";

const WIDTH = 800;
const HEIGHT = 600;

/** A camera that sees the world from (0, 0) to (800, 600) as pixels, plus a scale */
const camera = (scale = 1, left = 0, top = 0) =>
	new OrthographicCamera(left, left + WIDTH * scale, top, top + HEIGHT * scale);

/**
 * Vertices at the given places, each with its rudder to the right (or as given),
 * named by its index, and with no children.
 */
const layout = (
	places: [number, number][],
	{
		distances,
		edges = [],
		names,
		radii,
		rudders,
	}: {
		distances?: number[];
		edges?: [number, number][];
		names?: string[];
		radii?: number[];
		rudders?: [number, number][];
	} = {},
): Layout => ({
	childCounts: new Uint32Array(places.length),
	controls: new Float32Array(0),
	distances: Float32Array.from(distances ?? places.map(() => 1)),
	edges: edges.map(([source, target]) => ({
		alias: false,
		control: 0,
		key: `${source}|${target}`,
		source,
		target,
	})),
	names: names ?? places.map((_, i) => `Name${i}`),
	radii: Float32Array.from(radii ?? places.map(() => 1)),
	rudders: Float32Array.from(
		places.flatMap(([x, y], i) => {
			const [rx, ry] = rudders?.[i] ?? [10, 0];
			return [x + rx, y + ry];
		}),
	),
	hasMore: new Uint8Array(places.length),
	hasVideos: new Uint8Array(places.length),
	shapes: new Uint8Array(places.length),
	vertexIds: places.map((_, i) => `a${i}`),
	vertexIndex: new Map(places.map((_, i) => [`a${i}`, i])),
	vertices: Float32Array.from(places.flat()),
});

const make = (options: { declutter?: boolean; maxLabels?: number } = {}) => {
	const { createCanvas } = fakeCanvasFactory();
	const atlas = new LabelAtlas({ createCanvas });
	const scene = new Scene();
	const layer = new LabelLayer(scene, { atlas, ...options });
	return { atlas, layer, scene };
};

/** What the drawn instances have, and not the room kept after them */
const attribute = (layer: LabelLayer, name: string) => {
	const buffer = layer.mesh.geometry.getAttribute(name);
	return Array.from(buffer.array).slice(
		0,
		layer.mesh.geometry.instanceCount * buffer.itemSize,
	);
};

const prepare = (layer: LabelLayer, view = camera()) =>
	layer.prepare(view, WIDTH, HEIGHT);

const step = (1 - MIN_LABEL_OPACITY) / FADE_FRAMES;

/** Prepare frame after frame, as the controller would, with the layout moving, until a fade is done */
const settle = (layer: LabelLayer, view = camera(), frames = 200) => {
	for (let i = 0; i < frames; i++) {
		if (!prepare(layer, view)) {
			return i + 1;
		}
	}
	return frames;
};

// Two labels that cover each other, and one that is clear
const crowded = (distances = [1, 0, 1]) =>
	layout(
		[
			[100, 100],
			[110, 105],
			[400, 300],
		],
		{ distances },
	);

describe("LabelLayer", () => {
	it("adds its mesh to the scene, and takes it away with its atlas", () => {
		const { layer, scene } = make();
		expect(scene.children).toContain(layer.mesh);
		layer.dispose();
		expect(scene.children).not.toContain(layer.mesh);
	});

	it("shows nothing before there is a layout, or for an empty one", () => {
		const { layer } = make();
		expect(prepare(layer)).toBe(false);
		expect(layer.count).toBe(0);
		layer.setLayout(layout([]));
		expect(prepare(layer)).toBe(false);
		expect(layer.count).toBe(0);
		layer.dispose();
	});

	it("draws a label for each vertex that is on the screen, and draws each once", () => {
		const { atlas, layer } = make();
		layer.setLayout(
			layout([
				[100, 100],
				[400, 300],
				[700, 500],
			]),
		);
		prepare(layer);
		expect(layer.count).toBe(3);
		expect(atlas.size).toBe(3);
		prepare(layer);
		expect(atlas.size).toBe(3);
		layer.dispose();
	});

	it("sets each label's instance: where it is, which way, how big, where in the atlas, and how clear", () => {
		const { atlas, layer } = make();
		layer.setLayout(layout([[400, 300]], { radii: [1], rudders: [[0, -5]] }));
		prepare(layer);
		const entry = atlas.get("Name0");
		expect(attribute(layer, "instanceCenter").slice(0, 2)).toEqual([400, 300]);
		expect(attribute(layer, "instanceDirection").slice(0, 2)).toEqual([0, -1]);
		expect(attribute(layer, "instanceSize").slice(0, 2)).toEqual([
			entry.width,
			LABEL_HEIGHT,
		]);
		const uv = attribute(layer, "instanceUv").slice(0, 4);
		expect(uv[0]).toBeCloseTo(entry.u0);
		expect(uv[1]).toBeCloseTo(entry.v0);
		expect(uv[2]).toBeCloseTo(entry.u1);
		expect(uv[3]).toBeCloseTo(entry.v1);
		// Where it starts out from, in world units, before the shader's own minimum
		expect(attribute(layer, "instanceReach")[0]).toBe(0.75);
		expect(attribute(layer, "instanceOpacity")[0]).toBe(1);
		layer.dispose();
	});

	it("faces the rudder, whichever way, and right if it is on its vertex", () => {
		const { layer } = make();
		layer.setLayout(
			layout(
				[
					[100, 100],
					[400, 300],
					[700, 500],
				],
				{
					rudders: [
						[-3, 0],
						[0, 0],
						[3, 4],
					],
				},
			),
		);
		prepare(layer);
		const dirs = attribute(layer, "instanceDirection");
		// The most important is drawn last, to be in front, and these are equal, so by their places
		expect(dirs.slice(0, 6)).toEqual([
			0.6000000238418579, 0.800000011920929, 1, 0, -1, 0,
		]);
		layer.dispose();
	});

	it("leaves out the labels of vertices that are well off the screen", () => {
		const { layer } = make();
		layer.setLayout(
			layout([
				[400, 300],
				[-2000, 300],
				[400, 5000],
			]),
		);
		prepare(layer);
		expect([...layer.shown]).toEqual([0]);
		// But one just beyond the edge is placed already
		layer.setLayout(
			layout([
				[-10, 300],
				[-2000, 300],
			]),
		);
		prepare(layer);
		expect([...layer.shown]).toEqual([0]);
		layer.dispose();
	});

	describe("room", () => {
		it("goes to the center, over a label that would cover it", () => {
			const { layer } = make();
			layer.setLayout(crowded([1, 0, 1]));
			prepare(layer);
			expect([...layer.chosen].sort()).toEqual([1, 2]);
			layer.dispose();
		});

		it("goes to the larger of vertices that are not at the center", () => {
			const { layer } = make();
			layer.setLayout(
				layout(
					[
						[100, 100],
						[110, 105],
					],
					{ distances: [1, 1], radii: [1, 9] },
				),
			);
			prepare(layer);
			expect([...layer.chosen]).toEqual([1]);
			layer.dispose();
		});

		it("is not enough for all, but still draws all, with those that have none faded", () => {
			const { layer } = make();
			layer.setLayout(crowded());
			prepare(layer);
			expect(layer.count).toBe(3);
			expect(layer.opacityOf(0)).toBeCloseTo(MIN_LABEL_OPACITY, 5);
			expect(layer.opacityOf(1)).toBe(1);
			expect(layer.opacityOf(2)).toBe(1);
			// Back to front: the faded one is behind
			const opacities = attribute(layer, "instanceOpacity");
			expect(Array.from(opacities).sort()).toEqual(
				[Math.fround(MIN_LABEL_OPACITY), 1, 1].sort(),
			);
			layer.dispose();
		});

		it("is greater zoomed in, where there is more room", () => {
			const { layer } = make();
			const places: [number, number][] = [];
			for (let i = 0; i < 10; i++) {
				places.push([100 + i * 50, 300]);
			}
			layer.setLayout(layout(places, { rudders: places.map(() => [0, 5]) }));
			// At 5 world units a pixel, ten vertices 50 units apart are 10 pixels apart
			prepare(layer, camera(5, -200, -500));
			const far = layer.chosen.size;
			// Zooming in is a change to the camera, which is acted on after a wait
			for (let i = 0; i <= RELAYOUT_FRAMES; i++) {
				prepare(layer, camera(0.5, 200, 250));
			}
			expect(layer.chosen.size).toBeGreaterThan(far);
			layer.dispose();
		});

		it("is for no more labels than it is allowed", () => {
			const { layer } = make({ maxLabels: 2 });
			layer.setLayout(
				layout([
					[100, 100],
					[400, 100],
					[700, 100],
					[100, 400],
				]),
			);
			prepare(layer);
			expect(layer.count).toBe(2);
			layer.dispose();
		});

		it("is not needed when decluttering is off, and every label is clear", () => {
			const { layer } = make({ declutter: false });
			layer.setLayout(crowded());
			prepare(layer);
			expect(layer.count).toBe(3);
			expect(layer.chosen.size).toBe(0);
			for (let i = 0; i < 3; i++) {
				expect(layer.opacityOf(i)).toBe(1);
			}
			expect(prepare(layer)).toBe(false);
			layer.dispose();
		});
	});

	describe("fading", () => {
		it("starts a new graph at where each label is headed, and does not fade it in", () => {
			const { layer } = make();
			layer.setLayout(crowded());
			expect(prepare(layer)).toBe(false);
			expect(layer.opacityOf(0)).toBeCloseTo(MIN_LABEL_OPACITY, 5);
			expect(layer.opacityOf(1)).toBe(1);
			layer.dispose();
		});

		it("fades a label a step each frame, in either direction, and asks for frames until done", () => {
			const { layer } = make();
			layer.setLayout(crowded([1, 0, 1]));
			prepare(layer);
			// Now the hovered, which covers it, has room, and the center loses it
			layer.setHovered(0);
			expect(prepare(layer)).toBe(true);
			expect(layer.chosen.has(0)).toBe(true);
			expect(layer.chosen.has(1)).toBe(false);
			expect(layer.opacityOf(0)).toBeCloseTo(MIN_LABEL_OPACITY + step);
			expect(layer.opacityOf(1)).toBeCloseTo(1 - step);
			// Steady steps, and no overshoot, until both arrive
			let last = layer.opacityOf(0);
			let frames = 1;
			while (prepare(layer) && frames < 100) {
				expect(layer.opacityOf(0)).toBeGreaterThan(last - 1e-9);
				last = layer.opacityOf(0);
				frames += 1;
			}
			expect(layer.opacityOf(0)).toBe(1);
			expect(layer.opacityOf(1)).toBeCloseTo(MIN_LABEL_OPACITY, 5);
			expect(frames).toBeLessThanOrEqual(FADE_FRAMES + 1);
			expect(frames).toBeGreaterThanOrEqual(FADE_FRAMES - 1);
			layer.dispose();
		});

		it("is done, and asks for no more frames, when everything has arrived", () => {
			const { layer } = make();
			layer.setLayout(crowded());
			prepare(layer);
			layer.setHovered(0);
			settle(layer);
			expect(prepare(layer)).toBe(false);
			layer.dispose();
		});

		it("uploads the opacities each frame", () => {
			const { layer } = make();
			layer.setLayout(crowded());
			const opacity = layer.mesh.geometry.getAttribute(
				"instanceOpacity",
			) as InstancedBufferAttribute;
			const version = opacity.version;
			prepare(layer);
			expect(opacity.version).toBe(version + 1);
			layer.dispose();
		});
	});

	describe("steadiness", () => {
		it("keeps who has room as the graph moves, until it has waited, and then chooses again", () => {
			const { layer } = make();
			const next = layout(
				[
					[100, 100],
					[400, 100],
				],
				{ distances: [0, 1] },
			);
			layer.setLayout(next);
			prepare(layer);
			expect([...layer.chosen].sort()).toEqual([0, 1]);
			// The second comes on top of the first, which has the room
			next.vertices[2] = 110;
			next.vertices[3] = 105;
			next.rudders[2] = 120;
			next.rudders[3] = 105;
			layer.update();
			// Frames pass, and the choice stays, but frames are asked for, to make it
			for (let i = 0; i < RELAYOUT_FRAMES - 1; i++) {
				expect(prepare(layer)).toBe(true);
				expect([...layer.chosen].sort()).toEqual([0, 1]);
			}
			let done = false;
			for (let i = 0; i < 3 && !done; i++) {
				prepare(layer);
				done = layer.chosen.size === 1;
			}
			expect([...layer.chosen]).toEqual([0]);
			layer.dispose();
		});

		it("does not choose again when nothing has moved", () => {
			const { layer } = make();
			layer.setLayout(crowded());
			prepare(layer);
			const chosen = layer.chosen;
			for (let i = 0; i < RELAYOUT_FRAMES * 2; i++) {
				expect(prepare(layer)).toBe(false);
			}
			expect(layer.chosen).toBe(chosen);
			layer.dispose();
		});

		it("chooses again for a camera that moved far, and not for a small move", () => {
			const { layer } = make();
			layer.setLayout(crowded());
			prepare(layer);
			const chosen = layer.chosen;
			for (let i = 0; i <= RELAYOUT_FRAMES; i++) {
				prepare(layer, camera(1, 3, 0));
			}
			expect(layer.chosen).toBe(chosen);
			for (let i = 0; i <= RELAYOUT_FRAMES; i++) {
				prepare(layer, camera(1, 300, 0));
			}
			expect(layer.chosen).not.toBe(chosen);
			layer.dispose();
		});

		it("keeps room for a label that had it, where it still fits, over one wanted more", () => {
			const { layer } = make();
			const next = layout(
				[
					[100, 100],
					[5000, 100],
				],
				{ distances: [1, 0] },
			);
			layer.setLayout(next);
			prepare(layer);
			expect([...layer.chosen]).toEqual([0]);
			// The center comes in beside it, and is wanted more, but the one that is there stays
			next.vertices[2] = 115;
			next.rudders[2] = 125;
			layer.update();
			for (let i = 0; i <= RELAYOUT_FRAMES + 1; i++) {
				prepare(layer);
			}
			expect([...layer.chosen]).toEqual([0]);
			layer.dispose();
		});
	});

	describe("hover", () => {
		const places: [number, number][] = [
			[100, 100],
			[400, 100],
			[100, 400],
			[400, 400],
		];

		it("draws the hovered vertex's label, and then its neighbors', before the rest", () => {
			const { layer } = make({ maxLabels: 2 });
			// Vertex 3 is the least wanted, by its place in the order, but is hovered, and 2 is its neighbor
			layer.setLayout(layout(places, { edges: [[2, 3]], radii: [9, 8, 1, 1] }));
			prepare(layer);
			expect([...layer.shown].sort()).toEqual([0, 1]);
			layer.setHovered(3);
			prepare(layer);
			expect([...layer.shown].sort()).toEqual([2, 3]);
			layer.dispose();
		});

		it("draws the labels of both ends of the selected edge, before the rest, and stops when it is not selected", () => {
			const { layer } = make({ maxLabels: 2 });
			// 2 and 3 are the least wanted, but are joined by the selected edge
			layer.setLayout(layout(places, { edges: [[2, 3]], radii: [9, 8, 1, 1] }));
			prepare(layer);
			expect([...layer.shown].sort()).toEqual([0, 1]);
			layer.setSelected(-1, 0);
			prepare(layer);
			expect([...layer.shown].sort()).toEqual([2, 3]);
			layer.setSelected(-1, -1);
			prepare(layer);
			expect([...layer.shown].sort()).toEqual([0, 1]);
			layer.dispose();
		});

		it("gives the labels of the selected edge's ends room at once, over another that had it", () => {
			const { layer } = make();
			layer.setLayout(
				layout(
					[
						[100, 100],
						[110, 105],
						[400, 400],
					],
					{ distances: [0, 1, 1], edges: [[1, 2]] },
				),
			);
			prepare(layer);
			expect([...layer.chosen]).toEqual([0, 2]);
			layer.setSelected(-1, 0);
			prepare(layer);
			expect([...layer.chosen].sort()).toEqual([1, 2]);
			layer.dispose();
		});

		it("gives the hovered label room at once, over another that had it, and takes it back after", () => {
			const { layer } = make();
			layer.setLayout(
				layout(
					[
						[100, 100],
						[110, 105],
					],
					{ distances: [0, 1] },
				),
			);
			prepare(layer);
			expect([...layer.chosen]).toEqual([0]);
			layer.setHovered(1);
			prepare(layer);
			expect([...layer.chosen]).toEqual([1]);
			layer.setHovered(-1);
			prepare(layer);
			expect([...layer.chosen]).toEqual([0]);
			layer.dispose();
		});

		it("draws the most important label last, so that it is in front", () => {
			const { layer } = make();
			// 2 is the center; 3 is the largest of the rest
			layer.setLayout(
				layout(
					[
						[100, 100],
						[110, 105],
						[120, 100],
						[130, 105],
					],
					{ distances: [1, 1, 0, 1], radii: [1, 1, 1, 4] },
				),
			);
			prepare(layer);
			const centers = attribute(layer, "instanceCenter");
			// Back to front: the largest, and then the center, which is the most wanted
			expect(centers.slice(-4)).toEqual([130, 105, 120, 100]);
			layer.setHovered(0);
			prepare(layer);
			expect(attribute(layer, "instanceCenter").slice(-2)).toEqual([100, 100]);
			layer.dispose();
		});

		it("forgets the hover for a new layout", () => {
			const { layer } = make({ maxLabels: 1 });
			layer.setLayout(layout(places, { radii: [9, 8, 1, 1] }));
			layer.setHovered(3);
			layer.setLayout(layout(places, { radii: [9, 8, 1, 1] }));
			prepare(layer);
			expect([...layer.shown]).toEqual([0]);
			layer.dispose();
		});
	});

	it("draws every label, even those that cover each other, as the graph moves", () => {
		const { layer } = make();
		const next = layout([
			[100, 100],
			[110, 105],
			[115, 100],
			[400, 300],
		]);
		layer.setLayout(next);
		prepare(layer);
		expect(layer.count).toBe(4);
		// Wherever they go, none comes or goes
		for (let step = 0; step < 20; step++) {
			next.vertices[0] = 100 + step * 15;
			next.vertices[2] = 400 - step * 10;
			layer.update();
			prepare(layer);
			expect(layer.count).toBe(4);
		}
		layer.dispose();
	});

	it("draws no more than the atlas has room for, and does not clear it as the graph moves", () => {
		const { atlas, layer } = make();
		const count = 2000;
		const places: [number, number][] = Array.from({ length: count }, (_, i) => [
			(i % 40) * 20,
			Math.floor(i / 40) * 10,
		]);
		const names = places.map((_, i) => `${"m".repeat(31)}${i}`);
		layer.setLayout(layout(places, { names }));
		const generation = atlas.generation;
		prepare(layer, camera(4));
		expect(layer.count).toBeGreaterThan(300);
		expect(layer.count).toBeLessThan(count);
		prepare(layer, camera(4, 100, 50));
		prepare(layer, camera(4, 300, 100));
		expect(atlas.generation).toBe(generation);
		layer.dispose();
	});

	it("turns a label toward a rudder that has moved, rather than jumping", () => {
		const { layer } = make();
		const next = layout([[400, 300]]);
		layer.setLayout(next);
		prepare(layer);
		expect(attribute(layer, "instanceDirection").slice(0, 2)).toEqual([1, 0]);
		// The rudder is now below
		next.rudders[0] = 400;
		next.rudders[1] = 310;
		prepare(layer);
		const [dx, dy] = attribute(layer, "instanceDirection");
		expect(dx).toBeCloseTo(0.75 / Math.hypot(0.75, 0.25), 5);
		expect(dy).toBeCloseTo(0.25 / Math.hypot(0.75, 0.25), 5);
		layer.dispose();
	});

	it("follows its vertex as it moves", () => {
		const { layer } = make();
		const next = layout([[400, 300]]);
		layer.setLayout(next);
		prepare(layer);
		next.vertices[0] = 500;
		prepare(layer);
		expect(attribute(layer, "instanceCenter").slice(0, 2)).toEqual([500, 300]);
		layer.dispose();
	});

	it("tells the shader how big a pixel is", () => {
		const { layer } = make();
		layer.setLayout(layout([[400, 300]]));
		prepare(layer, camera(2));
		expect(layer.mesh.material.uniforms.uPixel.value).toBe(2);
		layer.dispose();
	});

	it("uploads the instances and the atlas when it has drawn something new, and the atlas only then", () => {
		const { atlas, layer } = make();
		layer.setLayout(layout([[400, 300]]));
		const centers = layer.mesh.geometry.getAttribute(
			"instanceCenter",
		) as InstancedBufferAttribute;
		const textureVersion = atlas.texture.version;
		const centerVersion = centers.version;
		prepare(layer);
		expect(atlas.texture.version).toBe(textureVersion + 1);
		expect(centers.version).toBe(centerVersion + 1);
		expect(atlas.dirty).toBe(false);
		// Nothing new to draw, but the instances are sent again
		prepare(layer);
		expect(atlas.texture.version).toBe(textureVersion + 1);
		expect(centers.version).toBe(centerVersion + 2);
		layer.dispose();
	});

	it("shows nothing for a viewport that has no size", () => {
		const { layer } = make();
		layer.setLayout(layout([[400, 300]]));
		expect(layer.prepare(camera(), 0, 0)).toBe(false);
		expect(layer.count).toBe(0);
		layer.dispose();
	});

	it("starts again for a new layout, and shows nothing until it is prepared", () => {
		const { layer } = make();
		layer.setLayout(layout([[400, 300]]));
		prepare(layer);
		expect(layer.count).toBe(1);
		layer.setLayout(layout([[400, 300]]));
		expect(layer.count).toBe(0);
		expect(layer.shown.size).toBe(0);
		layer.dispose();
	});
});

describe("LabelLayer marks for vertices with more edges", () => {
	// Three vertices in a row, the first and third with more edges than are shown,
	// and the rudders of all to the right, so the labels run to the right
	const withMore = () => ({
		...layout(
			[
				[100, 100],
				[300, 100],
				[500, 100],
			],
			{ rudders: [10, 10, 10].map(() => [10, 0] as [number, number]) },
		),
		hasMore: Uint8Array.of(1, 0, 1),
	});
	const marks = (layer: LabelLayer, labels: number) => {
		const dirs = attribute(layer, "instanceDirection");
		const centers = attribute(layer, "instanceCenter");
		return {
			centers: centers.slice(2 * labels),
			dirs: dirs.slice(2 * labels),
		};
	};

	it("draws none until a vertex that has more is hovered or selected", () => {
		const { layer } = make();
		layer.setLayout(withMore());
		prepare(layer);
		expect(layer.count).toBe(3);
		layer.setHovered(1);
		prepare(layer);
		expect(layer.count).toBe(3);
		layer.setSelected(1);
		prepare(layer);
		expect(layer.count).toBe(3);
		layer.dispose();
	});

	it("puts a mark on the side of a hovered vertex that is opposite its label", () => {
		const { layer } = make();
		layer.setLayout(withMore());
		layer.setHovered(0);
		prepare(layer);
		expect(layer.count).toBe(4);
		const { centers, dirs } = marks(layer, 3);
		expect(centers).toEqual([100, 100]);
		// The label runs right, from a rudder on the right, so the mark runs left
		expect(dirs[0]).toBeCloseTo(-1, 6);
		expect(dirs[1]).toBeCloseTo(0, 6);
		layer.dispose();
	});

	it("starts the mark as near a triangle's side as its label is to its point", () => {
		const { layer } = make();
		const triangles = { ...withMore(), shapes: Uint8Array.of(2, 2, 2) };
		layer.setLayout(triangles);
		layer.setHovered(0);
		prepare(layer);
		const reach = attribute(layer, "instanceReach");
		// The label is at the point, and the mark is across from it, at a side
		expect(reach[0]).toBeCloseTo(labelReach(1, false, 0, 2, 0), 6);
		expect(reach[3]).toBeCloseTo(labelReach(1, false, 0, 2, Math.PI), 6);
		expect(reach[3]).toBeCloseTo(reach[0] / 2, 6);
		layer.dispose();
	});

	it("marks the selected vertex too, and the hovered and the selected are two marks", () => {
		const { layer } = make();
		layer.setLayout(withMore());
		layer.setHovered(0);
		layer.setSelected(2);
		prepare(layer);
		expect(layer.count).toBe(5);
		expect(marks(layer, 3).centers).toEqual([100, 100, 500, 100]);
		// One vertex both hovered and selected has one mark
		layer.setSelected(0);
		prepare(layer);
		expect(layer.count).toBe(4);
		layer.dispose();
	});

	it("takes its mark away when the vertex is no longer hovered or selected", () => {
		const { layer } = make();
		layer.setLayout(withMore());
		layer.setSelected(2);
		prepare(layer);
		expect(layer.count).toBe(4);
		layer.setSelected(-1);
		prepare(layer);
		expect(layer.count).toBe(3);
		layer.dispose();
	});
	describe("videos icon", () => {
		const withVideos = () => ({
			...withMore(),
			hasMore: Uint8Array.of(1, 0, 1),
			hasVideos: Uint8Array.of(1, 1, 0),
		});

		it("is drawn for a hovered or selected vertex that has videos, and not otherwise", () => {
			const { layer } = make();
			layer.setLayout(withVideos());
			prepare(layer);
			expect(layer.count).toBe(3);
			layer.setHovered(1);
			prepare(layer);
			expect(layer.count).toBe(4);
			layer.setSelected(1);
			prepare(layer);
			expect(layer.count).toBe(4);
			layer.dispose();
		});

		it("replaces the more mark on a vertex that has both", () => {
			const { atlas, layer } = make();
			layer.setLayout(withVideos());
			layer.setHovered(0);
			prepare(layer);
			expect(layer.count).toBe(4);
			const uv = attribute(layer, "instanceUv").slice(12, 16);
			const more = atlas.get(MORE_MARK);
			expect([...uv]).not.toEqual(
				[more.u0, more.v0, more.u1, more.v1].map(Math.fround),
			);
			// And a vertex with more edges only still has the "+"
			layer.setHovered(2);
			prepare(layer);
			const plus = attribute(layer, "instanceUv").slice(12, 16);
			expect([...plus]).toEqual(
				[more.u0, more.v0, more.u1, more.v1].map(Math.fround),
			);
			layer.dispose();
		});

		it("can be hit only while its vertex is selected and it is shown", () => {
			const { layer } = make();
			layer.setLayout(withVideos());
			layer.setHovered(1);
			prepare(layer);
			expect(layer.iconAt(289, 100, 1)).toBe(-1);
			layer.setSelected(1);
			prepare(layer);
			// On the side opposite the label, which runs right
			expect(layer.iconAt(289, 100, 1)).toBe(1);
			expect(layer.iconAt(320, 100, 1)).toBe(-1);
			expect(layer.iconAt(289, 140, 1)).toBe(-1);
			layer.setSelected(-1);
			layer.setHovered(-1);
			prepare(layer);
			expect(layer.iconAt(289, 100, 1)).toBe(-1);
			layer.dispose();
		});

		it("is drawn with a halo while it is hovered, and not otherwise", () => {
			const { layer } = make();
			layer.setLayout(withVideos());
			layer.setSelected(1);
			prepare(layer);
			const plain = [...attribute(layer, "instanceUv").slice(12, 16)];
			layer.setHoveredIcon(1);
			prepare(layer);
			const halo = [...attribute(layer, "instanceUv").slice(12, 16)];
			expect(halo).not.toEqual(plain);
			layer.setHoveredIcon(-1);
			prepare(layer);
			expect([...attribute(layer, "instanceUv").slice(12, 16)]).toEqual(plain);
			layer.dispose();
		});

		it("is as wide as the core of a release's circle, and no smaller than it can be made out", () => {
			const { layer } = make();
			layer.setLayout(withVideos());
			layer.setHovered(0);
			// Zoomed in, a pixel is a fraction of a world unit, so the core is wide.
			// Only the first vertex is on the screen, so its mark is the second instance.
			layer.prepare(camera(0.1, 80, 90), WIDTH, HEIGHT);
			const near = attribute(layer, "instanceSize").slice(2, 4);
			expect(near[0]).toBeGreaterThan(
				MIN_ICON_PIXELS * (LABEL_HEIGHT / ICON_GLYPH),
			);
			expect(near[0]).toBeCloseTo(near[1], 6);
			// Zoomed out, the core is less than a pixel, and the icon stops at its least
			prepare(layer);
			const far = attribute(layer, "instanceSize").slice(6, 8);
			expect(far[0]).toBeCloseTo(
				MIN_ICON_PIXELS * (LABEL_HEIGHT / ICON_GLYPH),
				6,
			);
			layer.dispose();
		});
	});

	describe("hovered edge's name", () => {
		const named = () => {
			const base = withMore();
			return {
				...base,
				edges: [
					// Straight, from (100, 100) to (300, 100)
					{
						alias: true,
						control: 0,
						key: "a0|a1",
						name: "Alias Of",
						source: 0,
						target: 1,
					},
					// Straight, from (300, 100) back to (100, 100)
					{
						alias: true,
						control: 0,
						key: "a1|a0",
						name: "Produced By",
						source: 1,
						target: 0,
					},
					{ alias: true, control: 0, key: "a1|a2", source: 1, target: 2 },
				],
			};
		};

		it("is drawn at the point of the edge the cursor is at, centered, along the edge", () => {
			const { atlas, layer } = make();
			layer.setLayout(named());
			prepare(layer);
			expect(layer.count).toBe(3);
			layer.setHoveredEdge(0, 0.25);
			prepare(layer);
			expect(layer.count).toBe(4);
			const [x, y] = attribute(layer, "instanceCenter").slice(6, 8);
			expect(x).toBeCloseTo(150, 4);
			expect(y).toBeCloseTo(100, 4);
			const dir = attribute(layer, "instanceDirection").slice(6, 8);
			expect(dir[0]).toBeCloseTo(1, 6);
			expect(dir[1]).toBeCloseTo(0, 6);
			expect(attribute(layer, "instanceCentered")[3]).toBe(1);
			// The others are not
			expect(attribute(layer, "instanceCentered").slice(0, 3)).toEqual([
				0, 0, 0,
			]);
			const size = attribute(layer, "instanceSize").slice(6, 8);
			expect(size[0]).toBe(atlas.get("Alias Of").width);
			layer.dispose();
		});

		it("runs the way the edge does at that point, from its source to its target", () => {
			const { layer } = make();
			layer.setLayout(named());
			layer.setHoveredEdge(1, 0.5);
			prepare(layer);
			const dir = attribute(layer, "instanceDirection").slice(6, 8);
			expect(dir[0]).toBeCloseTo(-1, 6);
			expect(dir[1]).toBeCloseTo(0, 6);
			layer.dispose();
		});

		it("follows a curve's bend", () => {
			const { layer } = make();
			const bent = named();
			// From (100, 100) to (300, 100), bending toward (200, 300)
			bent.controls = Float32Array.of(200, 300);
			bent.edges = [{ ...bent.edges[0], alias: false }];
			layer.setLayout(bent);
			layer.setHoveredEdge(0, 0.5);
			prepare(layer);
			const [x, y] = attribute(layer, "instanceCenter").slice(6, 8);
			expect(x).toBeCloseTo(200, 4);
			expect(y).toBeCloseTo(200, 4);
			// Halfway along, the curve runs level
			const dir = attribute(layer, "instanceDirection").slice(6, 8);
			expect(dir[0]).toBeCloseTo(1, 6);
			expect(dir[1]).toBeCloseTo(0, 6);
			layer.dispose();
		});

		it("is not drawn for an edge without a name, or once the edge is not hovered", () => {
			const { layer } = make();
			layer.setLayout(named());
			layer.setHoveredEdge(2, 0.5);
			prepare(layer);
			expect(layer.count).toBe(3);
			layer.setHoveredEdge(0, 0.5);
			prepare(layer);
			expect(layer.count).toBe(4);
			layer.setHoveredEdge(-1);
			prepare(layer);
			expect(layer.count).toBe(3);
			layer.dispose();
		});
	});
});
