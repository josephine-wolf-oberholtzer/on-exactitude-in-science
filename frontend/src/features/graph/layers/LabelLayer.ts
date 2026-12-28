import {
	DoubleSide,
	DynamicDrawUsage,
	Float32BufferAttribute,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	Mesh,
	type OrthographicCamera,
	type Scene,
	ShaderMaterial,
	Vector2,
} from "three";
import type { GraphLayer } from "../GraphController";
import type { Layout } from "../simulation/GraphSimulation";
import { ICON_GLYPH, LABEL_HEIGHT, LabelAtlas } from "./labels/LabelAtlas";
import { chooseLabels, labelRect, type Rect } from "./labels/placement";
import {
	FADE_FRAMES,
	MIN_LABEL_OPACITY,
	RELAYOUT_FRAMES,
	VIEW_MOVE_PIXELS,
	VIEW_ZOOM_RATIO,
} from "./labels/settings";
import { CORE_RADIUS, labelReach, MIN_CORE_PIXELS } from "./VertexLayer";

/** Space between a vertex and the start of its label, in pixels */
export const GAP_PIXELS = 3;
/** Labels this far off the screen are still placed, so that they do not pop in at its edge */
const MARGIN_PIXELS = 24;
/** How much of the way to its rudder's direction a label turns each frame */
const TURN = 0.25;
/** Drawn after the vertices, so over them */
export const RENDER_ORDER = 2;
/**
 * What is drawn on the far side of a vertex that has edges which are not shown,
 * while it is hovered or selected
 */
export const MORE_MARK = "+";
/**
 * The path of Material UI's "YouTube" icon, drawn instead of the mark for a
 * vertex that has videos
 */
export const VIDEOS_ICON_PATH =
	"M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z";
/** Smallest the icon is drawn, in pixels, so that it can be made out when the core is small */
export const MIN_ICON_PIXELS = 15;
/** How much wider the icon is than a release's core, which it is the size of, before the least */
export const ICON_SCALE = 1.5;
/** Pixels beyond the icon that still count as on it */
export const ICON_HIT_SLOP_PIXELS = 3;
/**
 * How far a label on an edge is lifted off it, perpendicular to it, from its
 * middle to the edge, in pixels
 */
export const EDGE_LABEL_LIFT_PIXELS = LABEL_HEIGHT / 2 + 2;
/** The most such marks at once: one for the hovered vertex, one for the selected */
const MORE_MARK_CAPACITY = 2;

const VERTEX_SHADER = /* glsl */ `
	uniform float uPixel;

	attribute vec2 instanceCenter;
	attribute vec2 instanceDirection;
	attribute float instanceReach;
	attribute vec2 instanceSize;
	attribute vec4 instanceUv;
	attribute float instanceOpacity;
	// 1 for a label that is centered on its point, and sits above it, as an edge's does
	attribute float instanceCentered;

	varying vec2 vUv;
	varying float vOpacity;

	void main() {
		// All of this is worked out in pixels on the screen, and then scaled to the world
		float reach = max(instanceReach / uPixel, ${(MIN_CORE_PIXELS / 2).toFixed(1)});
		vec2 dir = instanceDirection;
		// A label reads left to right, so it faces the other way if its rudder is on the left
		bool flip = dir.x < 0.0;
		vec2 along = flip ? -dir : dir;
		vec2 across = vec2(-along.y, along.x);
		bool centered = instanceCentered > 0.5;
		float u = centered
			? (position.x - 0.5) * instanceSize.x
			: (flip ? -instanceSize.x : 0.0) + position.x * instanceSize.x;
		// Above the text's own baseline, which is what a centered label is
		float v = (position.y - 0.5) * instanceSize.y - (centered ? ${EDGE_LABEL_LIFT_PIXELS.toFixed(1)} : 0.0);
		vec2 offset = (centered ? vec2(0.0) : dir * (reach + ${GAP_PIXELS.toFixed(1)})) + along * u + across * v;
		vUv = mix(instanceUv.xy, instanceUv.zw, position.xy);
		vOpacity = instanceOpacity;
		vec2 world = instanceCenter + offset * uPixel;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 0.0, 1.0);
	}
`;

const FRAGMENT_SHADER = /* glsl */ `
	uniform sampler2D uAtlas;

	varying vec2 vUv;
	varying float vOpacity;

	void main() {
		vec4 texel = texture2D(uAtlas, vUv);
		float alpha = texel.a * vOpacity;
		if (alpha < 0.004) {
			discard;
		}
		gl_FragColor = vec4(texel.rgb, 1.0);
		#include <colorspace_fragment>
		gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
	}
`;

export interface LabelLayerOptions {
	/** Where labels are drawn. By default, one that uses the page's font. */
	atlas?: LabelAtlas;
	/**
	 * Fade the labels that have no room, so that those that have are clear. Without
	 * it, every label is fully opaque, whatever it covers. On by default.
	 */
	declutter?: boolean;
	/** The most labels drawn at once. By default, as many as the atlas can hold. */
	maxLabels?: number;
}

const pageAtlas = (): LabelAtlas => {
	const fontFamily = getComputedStyle(document.body).fontFamily || "sans-serif";
	const scale = Math.min(2, Math.ceil(globalThis.devicePixelRatio || 1));
	return new LabelAtlas({ fontFamily, scale });
};

/** Buffers for the instances of that many labels */
const allocate = (capacity: number) => {
	const attribute = (size: number) => {
		const buffer = new InstancedBufferAttribute(
			new Float32Array(capacity * size),
			size,
		);
		buffer.setUsage(DynamicDrawUsage);
		return buffer;
	};
	return {
		center: attribute(2),
		centered: attribute(1),
		direction: attribute(2),
		opacity: attribute(1),
		reach: attribute(1),
		size: attribute(2),
		uv: attribute(4),
	};
};

/** Where a videos icon is, as a square: its center in the world, and half its side in pixels */
interface IconBox {
	half: number;
	index: number;
	x: number;
	y: number;
}

/** Where the camera was looking, and how close, in pixels for each world unit */
interface View {
	x: number;
	y: number;
	zoom: number;
}

/**
 * The name of each vertex, beside it.
 *
 * A label starts at its vertex and runs in the direction of the vertex's rudder,
 * which the simulation keeps on the side that is away from the rest of the graph,
 * and so away from the other labels. It is turned to read left to right.
 *
 * Every label that is on the screen is drawn, but there is not room for all, so
 * those that have room are clear and the rest are faded, to
 * ``MIN_LABEL_OPACITY``. Room goes in order of importance, to a label that would
 * not cover one that was chosen already: the hovered vertex's, then its
 * neighbors', then the center's, and then the largest's. Labels fade between the
 * two over ``FADE_FRAMES``, rather than appear and vanish.
 *
 * So that labels stay put as the graph moves, who has room is chosen when the
 * graph or the hover changes, and again only after the camera or the simulation
 * has moved, and at most once in ``RELAYOUT_FRAMES``. Those that had room keep
 * it, where they still fit. Where labels overlap, the more important is in front.
 *
 * Labels are the same size on the screen at every zoom. Each is one instance, a
 * square that shows a part of the atlas, and all are drawn in one call.
 */
export class LabelLayer implements GraphLayer {
	readonly atlas: LabelAtlas;
	readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
	#attributes: ReturnType<typeof allocate> = allocate(0);
	/** Who had room at the last choosing */
	#chosen = new Set<number>();
	/** Where the camera was at the last choosing */
	#chosenView: View | null = null;
	readonly #declutter: boolean;
	#dirs = new Float32Array(0);
	/** Frames since who has room was last chosen */
	#frames = 0;
	/** Whether opacities should go to where they are headed at once, rather than fade, as for a new graph */
	#fresh = true;
	#hovered = -1;
	/** The edge under the cursor, and how far along its curve the cursor is */
	#hoveredEdge = -1;
	#hoveredEdgeAt = 0;
	/** The vertex whose videos icon is under the cursor */
	#hoveredIcon = -1;
	/** Where the selected vertex's videos icon is, if it is shown, as of the last frame */
	#icon: IconBox | null = null;
	#layout: Layout | undefined;
	/** The most that can be drawn at once, for this layout */
	#limit = 0;
	readonly #max: number;
	#neighbors = new Set<number>();
	/** How clear each label is now, by vertex */
	#opacity = new Float32Array(0);
	#order: number[] = [];
	/** Which labels were drawn last frame */
	#shown = new Set<number>();
	/** Whether to choose again as soon as there is a frame, whatever has moved */
	#rechoose = true;
	readonly #scene: Scene;
	#selected = -1;
	/** The vertices at the ends of the selected edge, if one is selected */
	#selectedEnds: number[] = [];
	readonly #size = new Vector2();
	/** Whether the simulation has moved since who has room was last chosen */
	#stale = false;
	#widths = new Float32Array(0);

	constructor(scene: Scene, options: LabelLayerOptions = {}) {
		this.#scene = scene;
		this.#declutter = options.declutter ?? true;
		this.#max = options.maxLabels ?? Number.POSITIVE_INFINITY;
		this.atlas = options.atlas ?? pageAtlas();
		this.mesh = new Mesh(
			this.#geometry(0),
			new ShaderMaterial({
				depthTest: false,
				depthWrite: false,
				fragmentShader: FRAGMENT_SHADER,
				premultipliedAlpha: true,
				side: DoubleSide,
				transparent: true,
				uniforms: {
					uAtlas: { value: this.atlas.texture },
					uPixel: { value: 1 },
				},
				vertexShader: VERTEX_SHADER,
			}),
		);
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = RENDER_ORDER;
		scene.add(this.mesh);
	}

	/** The vertices whose labels have room, by place in the layout */
	get chosen(): ReadonlySet<number> {
		return this.#chosen;
	}

	/** How many labels are drawn, clear or faded */
	get count(): number {
		return this.mesh.geometry.instanceCount;
	}

	/** The vertices whose labels are drawn, by place in the layout */
	get shown(): ReadonlySet<number> {
		return this.#shown;
	}

	/** How clear the label of a vertex is, by its place in the layout, from 0 to 1 */
	opacityOf(index: number): number {
		return this.#opacity[index] ?? 0;
	}

	dispose(): void {
		this.#scene.remove(this.mesh);
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
		this.atlas.dispose();
	}

	/**
	 * The edge under the cursor, by its place in the layout, or -1, and how far
	 * along its curve the cursor is, from 0 at its source to 1 at its target. Its
	 * name is drawn there, along the edge.
	 */
	setHoveredEdge(index: number, t = 0): void {
		this.#hoveredEdge = index;
		this.#hoveredEdgeAt = t;
	}

	/** Whether the videos icon of the vertex at a place in the layout is under the cursor */
	setHoveredIcon(index: number): void {
		this.#hoveredIcon = index;
	}

	/**
	 * The vertex whose videos icon is at a world point, or -1. Only the selected
	 * vertex's icon can be clicked, and only while it is shown.
	 *
	 * @param pixel How big a pixel is in world units
	 */
	iconAt(x: number, y: number, pixel: number): number {
		const icon = this.#icon;
		if (icon === null) {
			return -1;
		}
		const reach = (icon.half + ICON_HIT_SLOP_PIXELS) * pixel;
		return Math.abs(x - icon.x) <= reach && Math.abs(y - icon.y) <= reach
			? icon.index
			: -1;
	}

	setHovered(index: number): void {
		this.#hovered = index;
		this.#neighbors = new Set();
		if (index >= 0 && this.#layout) {
			for (const { source, target } of this.#layout.edges) {
				if (source === index) {
					this.#neighbors.add(target);
				} else if (target === index) {
					this.#neighbors.add(source);
				}
			}
		}
		// Whatever is wanted most has room, whoever had it before
		this.#chosen = new Set();
		this.#rechoose = true;
		this.#rank();
	}

	/**
	 * The selected vertex and the selected edge, by their places in the layout,
	 * each -1 for none. Both ends of a selected edge have clear labels, so that
	 * what it joins can be read.
	 */
	setSelected(index: number, edge = -1): void {
		this.#selected = index;
		const { source, target } = this.#layout?.edges[edge] ?? {};
		const ends =
			source === undefined || target === undefined ? [] : [source, target];
		const changed =
			ends.length !== this.#selectedEnds.length ||
			ends.some((end, i) => end !== this.#selectedEnds[i]);
		this.#selectedEnds = ends;
		if (changed) {
			this.#chosen = new Set();
			this.#rechoose = true;
			this.#rank();
		}
	}

	setLayout(layout: Layout): void {
		this.#layout = layout;
		this.#hovered = -1;
		this.#hoveredIcon = -1;
		this.#hoveredEdge = -1;
		this.#icon = null;
		this.#selected = -1;
		this.#selectedEnds = [];
		this.#neighbors = new Set();
		this.#chosen = new Set();
		this.#chosenView = null;
		this.#shown = new Set();
		this.#fresh = true;
		this.#rechoose = true;
		this.#stale = false;
		this.#dirs = new Float32Array(layout.names.length * 2);
		this.#opacity = new Float32Array(layout.names.length);
		this.#widths = Float32Array.from(layout.names, (name) =>
			this.atlas.measure(name),
		);
		this.#rank();
		// However many are wanted, no more than the atlas can hold, or it would be
		// cleared, and drawn again from nothing, with every frame
		this.#limit = Math.min(
			this.#max,
			this.atlas.fit(this.#order.map((i) => layout.names[i])),
		);
		const old = this.mesh.geometry;
		this.mesh.geometry = this.#geometry(this.#limit + MORE_MARK_CAPACITY + 1);
		old.dispose();
	}

	/**
	 * Set up the instances for the camera as it is, and fade the labels. Which are
	 * drawn depends on the camera, so this is done for each frame, before it is
	 * drawn: three.js sends instances to the GPU before ``onBeforeRender``, which
	 * would be too late.
	 *
	 * Returns whether something is still changing, and another frame is wanted.
	 */
	prepare(camera: OrthographicCamera, width: number, height: number): boolean {
		const layout = this.#layout;
		const size = this.#size.set(width, height);
		const geometry = this.mesh.geometry;
		if (!layout || size.x <= 0 || size.y <= 0 || layout.names.length === 0) {
			geometry.instanceCount = 0;
			this.#icon = null;
			return false;
		}
		const {
			childCounts,
			hasMore,
			hasVideos,
			names,
			radii,
			rudders,
			shapes,
			vertices,
		} = layout;
		const pixel = (camera.right - camera.left) / size.x;
		this.mesh.material.uniforms.uPixel.value = pixel;
		const zoom = 1 / pixel;
		const direction = (i: number): [number, number] => {
			const dx = rudders[2 * i] - vertices[2 * i];
			const dy = rudders[2 * i + 1] - vertices[2 * i + 1];
			const length = Math.hypot(dx, dy);
			// A rudder on its vertex says nothing, so face right
			return length < 1e-6 ? [1, 0] : [dx / length, dy / length];
		};
		const rectOf = (i: number): Rect | null => {
			const x = (vertices[2 * i] - camera.left) * zoom;
			const y = (vertices[2 * i + 1] - camera.top) * zoom;
			const [dx, dy] = direction(i);
			const reach =
				labelReach(radii[i], childCounts[i] > 0, pixel, shapes[i]) * zoom;
			const rect = labelRect(
				x,
				y,
				dx,
				dy,
				reach + GAP_PIXELS,
				this.#widths[i],
				LABEL_HEIGHT,
			);
			return rect.maxX < -MARGIN_PIXELS ||
				rect.minX > size.x + MARGIN_PIXELS ||
				rect.maxY < -MARGIN_PIXELS ||
				rect.minY > size.y + MARGIN_PIXELS
				? null
				: rect;
		};
		// Those on the screen, most important first
		const visible = this.#order
			.filter((i) => rectOf(i) !== null)
			.slice(0, this.#limit);

		// Who has room
		const view: View = {
			x: (camera.left + camera.right) / 2,
			y: (camera.top + camera.bottom) / 2,
			zoom,
		};
		const moved = this.#cameraMoved(view);
		let pending = false;
		let snap = false;
		if (this.#declutter) {
			const due = this.#rechoose || this.#frames >= RELAYOUT_FRAMES;
			if (this.#rechoose || (due && (this.#stale || moved))) {
				this.#chosen = new Set(
					chooseLabels(visible, rectOf, {
						forced: [this.#hovered, ...this.#selectedEnds],
						max: Number.POSITIVE_INFINITY,
						previous: this.#chosen,
					}),
				);
				this.#chosenView = view;
				this.#frames = 0;
				this.#rechoose = false;
				this.#stale = false;
				snap = this.#fresh;
				this.#fresh = false;
			} else {
				this.#frames += 1;
				pending = this.#stale || moved;
			}
		} else {
			snap = this.#fresh;
			this.#fresh = false;
		}

		// Turn toward the rudder rather than jump, for a label that was drawn already
		for (const i of visible) {
			const [rx, ry] = direction(i);
			let dx = rx;
			let dy = ry;
			if (this.#shown.has(i)) {
				dx = this.#dirs[2 * i] + (rx - this.#dirs[2 * i]) * TURN;
				dy = this.#dirs[2 * i + 1] + (ry - this.#dirs[2 * i + 1]) * TURN;
				const length = Math.hypot(dx, dy);
				[dx, dy] = length < 1e-6 ? [rx, ry] : [dx / length, dy / length];
			}
			this.#dirs[2 * i] = dx;
			this.#dirs[2 * i + 1] = dy;
		}

		// The hovered and selected vertices that have videos get the icon for them,
		// and those that have more edges than are shown get a "+", on the side that is
		// away from their labels, the icon instead of the "+" if both. It is not one
		// of the labels, and does not take room from them.
		const marked = [...new Set([this.#hovered, this.#selected])].filter(
			(i) =>
				i >= 0 &&
				(hasVideos[i] === 1 || hasMore[i] === 1) &&
				rectOf(i) !== null,
		);
		// Half again as wide as the core of a release's circle, which is the least
		// that its vertex is drawn
		const iconPixels = Math.max(
			MIN_ICON_PIXELS,
			ICON_SCALE * 2 * Math.max(CORE_RADIUS / pixel, MIN_CORE_PIXELS / 2),
		);

		// Fade toward clear for those with room, and toward the minimum for the rest
		const step = (1 - MIN_LABEL_OPACITY) / FADE_FRAMES;
		let fading = false;
		for (const i of visible) {
			const target =
				!this.#declutter || this.#chosen.has(i) ? 1 : MIN_LABEL_OPACITY;
			const now = this.#opacity[i];
			if (snap || Math.abs(target - now) <= step) {
				this.#opacity[i] = target;
			} else {
				this.#opacity[i] = now + Math.sign(target - now) * step;
				fading = true;
			}
		}

		const {
			center,
			centered,
			direction: dirs,
			opacity,
			reach,
			size: sizes,
			uv,
		} = this.#attributes;
		let icon: IconBox | null = null;
		const edgeLabel = this.#edgeLabel(layout);
		// Drawn last is in front, so the most important are last
		const last = visible.length - 1;
		// Drawing a label can clear the atlas, which loses those drawn before, so go again
		let generation = this.atlas.generation;
		for (let attempt = 0; attempt < 2; attempt++) {
			visible.forEach((i, rank) => {
				const k = last - rank;
				const entry = this.atlas.get(names[i]);
				(center.array as Float32Array).set(
					[vertices[2 * i], vertices[2 * i + 1]],
					2 * k,
				);
				(dirs.array as Float32Array).set(
					[this.#dirs[2 * i], this.#dirs[2 * i + 1]],
					2 * k,
				);
				(opacity.array as Float32Array)[k] = this.#opacity[i];
				(centered.array as Float32Array)[k] = 0;
				// A shape points to its rudder, and its label turns toward it, so
				// until it has, the label is a little off the way the shape points
				const [rx, ry] = direction(i);
				const turn = Math.atan2(
					this.#dirs[2 * i] * ry - this.#dirs[2 * i + 1] * rx,
					this.#dirs[2 * i] * rx + this.#dirs[2 * i + 1] * ry,
				);
				(reach.array as Float32Array)[k] = labelReach(
					radii[i],
					childCounts[i] > 0,
					0,
					shapes[i],
					turn,
				);
				(sizes.array as Float32Array).set([entry.width, entry.height], 2 * k);
				(uv.array as Float32Array).set(
					[entry.u0, entry.v0, entry.u1, entry.v1],
					4 * k,
				);
			});
			// The marks, after the labels, so in front of them
			marked.forEach((i, n) => {
				const videos = hasVideos[i] === 1;
				const mark = videos
					? this.atlas.icon("videos", VIDEOS_ICON_PATH, {
							halo: i === this.#selected && i === this.#hoveredIcon,
						})
					: this.atlas.get(MORE_MARK);
				const k = visible.length + n;
				const [dx, dy] =
					this.#shown.has(i) || visible.includes(i)
						? [this.#dirs[2 * i], this.#dirs[2 * i + 1]]
						: direction(i);
				(center.array as Float32Array).set(
					[vertices[2 * i], vertices[2 * i + 1]],
					2 * k,
				);
				(dirs.array as Float32Array).set([-dx, -dy], 2 * k);
				(opacity.array as Float32Array)[k] = 1;
				(centered.array as Float32Array)[k] = 0;
				const [rx, ry] = direction(i);
				// The mark runs the other way from the label, so it is half a turn from
				// the way the shape points, where a triangle has a side, not its point
				const turn = Math.atan2(dx * ry - dy * rx, dx * rx + dy * ry) + Math.PI;
				(reach.array as Float32Array)[k] = labelReach(
					radii[i],
					childCounts[i] > 0,
					0,
					shapes[i],
					turn,
				);
				// The icon's cell has room round its glyph, so it is drawn larger by that
				const side = (iconPixels * LABEL_HEIGHT) / ICON_GLYPH;
				if (videos && i === this.#selected) {
					// The cell starts a gap past the reach, and the glyph is in its middle
					const away =
						Math.max(
							(reach.array as Float32Array)[k] / pixel,
							MIN_CORE_PIXELS / 2,
						) +
						GAP_PIXELS +
						side / 2;
					icon = {
						half: iconPixels / 2,
						index: i,
						x: vertices[2 * i] - dx * away * pixel,
						y: vertices[2 * i + 1] - dy * away * pixel,
					};
				}
				(sizes.array as Float32Array).set(
					videos ? [side, side] : [mark.width, mark.height],
					2 * k,
				);
				(uv.array as Float32Array).set(
					[mark.u0, mark.v0, mark.u1, mark.v1],
					4 * k,
				);
			});
			if (edgeLabel) {
				// The edge's name, after the rest, so in front of them
				const k = visible.length + marked.length;
				const entry = this.atlas.get(edgeLabel.name);
				(center.array as Float32Array).set([edgeLabel.x, edgeLabel.y], 2 * k);
				(dirs.array as Float32Array).set([edgeLabel.dx, edgeLabel.dy], 2 * k);
				(opacity.array as Float32Array)[k] = 1;
				(centered.array as Float32Array)[k] = 1;
				(reach.array as Float32Array)[k] = 0;
				(sizes.array as Float32Array).set([entry.width, entry.height], 2 * k);
				(uv.array as Float32Array).set(
					[entry.u0, entry.v0, entry.u1, entry.v1],
					4 * k,
				);
			}
			if (this.atlas.generation === generation) {
				break;
			}
			generation = this.atlas.generation;
		}
		for (const attribute of Object.values(this.#attributes)) {
			attribute.needsUpdate = true;
		}
		if (this.atlas.dirty) {
			this.atlas.texture.needsUpdate = true;
			this.atlas.dirty = false;
		}
		this.#shown = new Set(visible);
		this.#icon = icon;
		geometry.instanceCount =
			visible.length + marked.length + (edgeLabel ? 1 : 0);
		return fading || pending;
	}

	/**
	 * Where the hovered edge's name goes, and which way it runs: the point of the
	 * edge's curve that the cursor is at, and the curve's direction there, which is
	 * the way the name reads. Null if no edge with a name is hovered.
	 */
	#edgeLabel(layout: Layout): {
		dx: number;
		dy: number;
		name: string;
		x: number;
		y: number;
	} | null {
		const edge = layout.edges[this.#hoveredEdge];
		if (!edge?.name) {
			return null;
		}
		const { controls, vertices } = layout;
		const x0 = vertices[2 * edge.source];
		const y0 = vertices[2 * edge.source + 1];
		const x1 = vertices[2 * edge.target];
		const y1 = vertices[2 * edge.target + 1];
		// An alias is straight, whatever its control point is
		const cx = edge.alias ? (x0 + x1) / 2 : controls[2 * edge.control];
		const cy = edge.alias ? (y0 + y1) / 2 : controls[2 * edge.control + 1];
		const t = Math.max(0, Math.min(1, this.#hoveredEdgeAt));
		const s = 1 - t;
		const dx = 2 * s * (cx - x0) + 2 * t * (x1 - cx);
		const dy = 2 * s * (cy - y0) + 2 * t * (y1 - cy);
		const length = Math.hypot(dx, dy);
		return {
			// An edge that has no direction here reads left to right
			dx: length < 1e-9 ? 1 : dx / length,
			dy: length < 1e-9 ? 0 : dy / length,
			name: edge.name,
			x: s * s * x0 + 2 * s * t * cx + t * t * x1,
			y: s * s * y0 + 2 * s * t * cy + t * t * y1,
		};
	}

	/** The simulation moved, so what has room may no longer */
	update(): void {
		this.#stale = true;
	}

	/** Whether the camera is far enough from where it was at the last choosing to choose again */
	#cameraMoved(view: View): boolean {
		const was = this.#chosenView;
		if (was === null) {
			return true;
		}
		return (
			Math.hypot(view.x - was.x, view.y - was.y) * view.zoom >
				VIEW_MOVE_PIXELS || Math.abs(view.zoom / was.zoom - 1) > VIEW_ZOOM_RATIO
		);
	}

	/** A geometry with room for the instances of that many labels */
	#geometry(capacity: number): InstancedBufferGeometry {
		this.#attributes = allocate(capacity);
		const geometry = new InstancedBufferGeometry();
		geometry.setAttribute(
			"position",
			new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3),
		);
		geometry.setIndex([0, 1, 2, 0, 2, 3]);
		geometry.setAttribute("instanceCenter", this.#attributes.center);
		geometry.setAttribute("instanceCentered", this.#attributes.centered);
		geometry.setAttribute("instanceDirection", this.#attributes.direction);
		geometry.setAttribute("instanceOpacity", this.#attributes.opacity);
		geometry.setAttribute("instanceReach", this.#attributes.reach);
		geometry.setAttribute("instanceSize", this.#attributes.size);
		geometry.setAttribute("instanceUv", this.#attributes.uv);
		geometry.instanceCount = 0;
		return geometry;
	}

	/**
	 * Most wanted first: the hovered, the ends of the selected edge, the hovered's
	 * neighbors, the center, and then the largest
	 */
	#rank(): void {
		const layout = this.#layout;
		if (!layout) {
			this.#order = [];
			return;
		}
		const { distances, radii } = layout;
		const rank = (i: number) =>
			i === this.#hovered
				? 3
				: this.#selectedEnds.includes(i)
					? 2
					: this.#neighbors.has(i)
						? 1
						: 0;
		this.#order = Array.from({ length: radii.length }, (_, i) => i).sort(
			(a, b) =>
				rank(b) - rank(a) ||
				Number(distances[b] === 0) - Number(distances[a] === 0) ||
				radii[b] - radii[a] ||
				distances[a] - distances[b] ||
				a - b,
		);
	}
}
