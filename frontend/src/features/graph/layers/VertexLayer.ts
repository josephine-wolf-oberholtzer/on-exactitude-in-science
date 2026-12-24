import {
	DoubleSide,
	DynamicDrawUsage,
	Float32BufferAttribute,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	Mesh,
	type Scene,
	ShaderMaterial,
} from "three";
import type { GraphLayer } from "../GraphController";
import type { Layout } from "../simulation/GraphSimulation";
import {
	SHAPE_CIRCLE,
	SHAPE_HOLLOW_CIRCLE,
	SHAPE_SQUARE,
	SHAPE_STAR,
	SHAPE_TRIANGLE,
} from "../simulation/shapes";
import { vertexColors } from "./colors";
import { trackPixelSize } from "./pixelSize";

/** Radius of the circle at the center of each vertex, in world units */
export const CORE_RADIUS = 0.75;
/** Where the ring of a vertex with children starts. It ends at the vertex's own radius. */
export const RING_INNER_RADIUS = 1.25;
/** However far out, a vertex is drawn at least this many pixels across */
export const MIN_CORE_PIXELS = 2;
/** The ring is fainter than the core */
export const RING_OPACITY = 0.6;
/** The halo of the vertex under the cursor: where it starts out from the vertex, and its width, in pixels */
export const HALO_GAP_PIXELS = 2;
export const HALO_PIXELS = 2;
/**
 * A square and a triangle are scaled to weigh about what the circle does, rather
 * than to fit inside it: the half-side of the square, and the half-side of the
 * triangle, as fractions of the circle's radius.
 */
export const SQUARE_SCALE = 0.886;
export const TRIANGLE_SCALE = 1.1;
/**
 * A star's points reach this far, as a fraction of the circle's radius, and its
 * waist is this fraction of that. Its ring and halo are circles round the points.
 */
export const STAR_SCALE = 1.25;
export const STAR_WAIST = 0.5;
/** How far out a shape's corners reach, as fractions of the circle's radius */
const SQUARE_REACH = SQUARE_SCALE * Math.SQRT2;
const TRIANGLE_REACH = (TRIANGLE_SCALE * 2) / Math.sqrt(3);
/**
 * A ring is at least this many pixels wide when the vertex has one child, and
 * a vertex with more children has a wider ring, by what the children add
 */
export const RING_MIN_PIXELS = 2;
/** How wide the ring of one child is in world units, when it can be: its radius, less where it starts */
const ONE_CHILD_RING_WIDTH = Math.SQRT2 - RING_INNER_RADIUS;
/**
 * A track is a small hollow circle, always the same size: this radius in world
 * units, and at least this many pixels, with an outline this many pixels thick
 */
export const TRACK_RADIUS = 0.6;
export const TRACK_MIN_PIXELS = 3;
export const TRACK_STROKE_PIXELS = 1.5;
/**
 * Every vertex has a solid black border outside its shape, as wide as the gap
 * between the hover halo and a ring. With a ring it is the whole space between
 * the shape and the ring.
 */
export const BORDER_PIXELS = HALO_GAP_PIXELS;
/**
 * A dark shadow round every vertex, as what floats over the graph casts: it
 * fades out over this many pixels from the vertex's outline, and is this dark
 * where it starts
 */
export const SHADOW_PIXELS = 12;
export const SHADOW_OPACITY = 0.2;
/**
 * The shadow of a selected vertex is in the vertex's own color, where the rest
 * are black: it is this opaque where it starts, and ``SELECTED_SHADOW_SCALE``
 * times as far reaching
 */
export const SELECTED_SHADOW_OPACITY = 0.15;
export const SELECTED_SHADOW_SCALE = 1.5;
/** Drawn after the edges, so over them */
export const RENDER_ORDER = 1;

/**
 * What a shape's size is made of, against the circle of the same weight: its
 * size as a fraction of the circle's radius, how much farther its size is than
 * the distance that it moves its outline by, how far out its corners reach as a
 * fraction of its size, and the scale of its ring, which is the shape's own
 * except that a star's ring is a circle.
 */
const shapeMetrics = (shape: number) =>
	shape === SHAPE_SQUARE
		? {
				circ: Math.SQRT2,
				grow: 1,
				scale: SQUARE_SCALE,
				ringScale: SQUARE_SCALE,
			}
		: shape === SHAPE_TRIANGLE
			? {
					circ: 2 / Math.sqrt(3),
					grow: Math.sqrt(3),
					scale: TRIANGLE_SCALE,
					ringScale: TRIANGLE_SCALE,
				}
			: shape === SHAPE_STAR
				? { circ: 1, grow: 1, scale: STAR_SCALE, ringScale: 1 }
				: { circ: 1, grow: 1, scale: 1, ringScale: 1 };

/**
 * Where a vertex's ring starts and ends, in the size of the shape that is drawn
 * there. It starts out past the border of the core, however small the core is
 * kept, and is at least ``RING_MIN_PIXELS`` wide with one child, and wider by
 * what more children add. The same as the shader works out.
 */
export const ringBounds = (
	radius: number,
	core: number,
	shape: number,
	pixel: number,
): { inner: number; outer: number } => {
	const { grow, scale, ringScale } = shapeMetrics(shape);
	const inner = Math.max(
		RING_INNER_RADIUS * ringScale,
		core * scale + BORDER_PIXELS * pixel * grow,
	);
	const extra = Math.max(radius, RING_INNER_RADIUS) - RING_INNER_RADIUS;
	const minimum = Math.max(
		0,
		RING_MIN_PIXELS * pixel * grow - ONE_CHILD_RING_WIDTH * ringScale,
	);
	return { inner, outer: inner + extra * ringScale + minimum };
};

/**
 * How far out from its center a vertex is drawn, in world units, when a pixel is
 * ``pixel`` units. The same as the shader works out.
 */
export const displayRadius = (
	radius: number,
	hasRing: boolean,
	pixel: number,
	shape: number = SHAPE_CIRCLE,
): number => {
	const hollow = shape === SHAPE_HOLLOW_CIRCLE;
	const core = hollow
		? Math.max(TRACK_RADIUS, TRACK_MIN_PIXELS * pixel)
		: Math.max(CORE_RADIUS, MIN_CORE_PIXELS * 0.5 * pixel);
	const { circ, scale } = shapeMetrics(shape);
	if (!hasRing) {
		return core * scale * circ + BORDER_PIXELS * pixel;
	}
	// A ring is the shape's, larger, so it reaches as far out as the shape does
	return Math.max(
		core * scale * circ,
		ringBounds(radius, core, shape, pixel).outer * circ,
	);
};

/**
 * How far out from its center a vertex is drawn along a direction, in world units,
 * where the direction is ``turn`` radians from the way its shape points, which is
 * the way to its rudder. A label runs that way, so this is where it starts. Unlike
 * ``displayRadius``, which is how far the shape's corners reach, it is only as far
 * as the outline goes in that direction: a square's flat side is nearer than its
 * corner, and a triangle's side is nearer than its point.
 */
export const labelReach = (
	radius: number,
	hasRing: boolean,
	pixel: number,
	shape: number = SHAPE_CIRCLE,
	turn = 0,
): number => {
	const reach = displayRadius(radius, hasRing, pixel, shape);
	if (shape !== SHAPE_SQUARE && shape !== SHAPE_TRIANGLE) {
		return reach;
	}
	const core = Math.max(CORE_RADIUS, MIN_CORE_PIXELS * 0.5 * pixel);
	const { scale } = shapeMetrics(shape);
	const outer = hasRing ? ringBounds(radius, core, shape, pixel).outer : 0;
	if (shape === SHAPE_SQUARE) {
		// Half a side, out to the border or the ring
		const half = hasRing
			? Math.max(core * scale, outer)
			: core * scale + BORDER_PIXELS * pixel;
		const distance =
			half / Math.max(Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn)));
		// Without a ring the corners are rounded by the border, a little nearer
		// than sharp ones would be
		return hasRing ? distance : Math.min(distance, reach);
	}
	// A triangle's point is twice as far out as its sides, which are at 60 degrees
	// either side of the point's way, and straight behind it
	const side = hasRing
		? Math.max(core * scale, outer) / Math.sqrt(3)
		: (core * scale) / Math.sqrt(3) + BORDER_PIXELS * pixel;
	let distance = Number.POSITIVE_INFINITY;
	for (const normal of [Math.PI / 3, -Math.PI / 3, Math.PI]) {
		const cosine = Math.cos(turn - normal);
		if (cosine > 1e-6) {
			distance = Math.min(distance, side / cosine);
		}
	}
	// Without a ring the point is rounded by the border, a little nearer than a
	// sharp one would be
	return hasRing ? distance : Math.min(distance, reach);
};

const VERTEX_SHADER = /* glsl */ `
	uniform float uPixel;

	attribute vec2 instanceCenter;
	attribute vec2 instanceRudder;
	attribute float instanceRadius;
	attribute float instanceRing;
	attribute float instanceShape;
	attribute vec3 instanceColor;
	attribute float instanceHover;
	attribute float instanceSelected;
	attribute float instanceHighlight;

	varying vec2 vLocal;
	varying vec2 vTurned;
	varying float vCore;
	varying float vShape;
	varying float vStroke;
	varying float vRingInner;
	varying float vRingOuter;
	varying float vHover;
	varying float vSelected;
	varying float vHighlight;
	varying vec3 vColor;

	void main() {
#ifdef ACTIVE_ONLY
		// The copy drawn on top keeps only what has a halo, and sends the rest off
		// the screen
		if (max(max(instanceHover, instanceSelected), instanceHighlight) < 0.5) {
			gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
			return;
		}
#endif
		bool hollow = abs(instanceShape - ${SHAPE_HOLLOW_CIRCLE.toFixed(1)}) < 0.5;
		// A vertex never shrinks to less than a few pixels, however far out
		float core = hollow
			? max(${TRACK_RADIUS.toFixed(3)}, ${TRACK_MIN_PIXELS.toFixed(1)} * uPixel)
			: max(${CORE_RADIUS.toFixed(3)}, ${MIN_CORE_PIXELS.toFixed(1)} * 0.5 * uPixel);
		// The shape's own measure, and how far out its corners reach
		float size = core;
		// The scale and reach of the ring, which are the shape's own but for a star,
		// whose ring is a circle round its points
		float ringScale = 1.0;
		float ringReach = 1.0;
		float reach = 1.0;
		if (abs(instanceShape - ${SHAPE_SQUARE.toFixed(1)}) < 0.5) {
			size = core * ${SQUARE_SCALE.toFixed(3)};
			reach = ${SQUARE_REACH.toFixed(4)};
			ringScale = ${SQUARE_SCALE.toFixed(3)};
			ringReach = reach;
		} else if (abs(instanceShape - ${SHAPE_TRIANGLE.toFixed(1)}) < 0.5) {
			size = core * ${TRIANGLE_SCALE.toFixed(3)};
			reach = ${TRIANGLE_REACH.toFixed(4)};
			ringScale = ${TRIANGLE_SCALE.toFixed(3)};
			ringReach = reach;
		} else if (abs(instanceShape - ${SHAPE_STAR.toFixed(1)}) < 0.5) {
			size = core * ${STAR_SCALE.toFixed(3)};
			reach = ${STAR_SCALE.toFixed(3)};
		}
		float grow = abs(instanceShape - ${SHAPE_TRIANGLE.toFixed(1)}) < 0.5 ? 1.7320508 : 1.0;
		// The ring, in the shape's own size: out past the core's border, and with
		// a width of at least so many pixels for one child, and more for more
		float ringInner = 0.0;
		float ringOuter = 0.0;
		if (instanceRing > 0.5) {
			ringInner = max(${RING_INNER_RADIUS.toFixed(3)} * ringScale, size + ${BORDER_PIXELS.toFixed(1)} * uPixel * grow);
			float extra = max(instanceRadius, ${RING_INNER_RADIUS.toFixed(3)}) - ${RING_INNER_RADIUS.toFixed(3)};
			float minimum = max(0.0, ${RING_MIN_PIXELS.toFixed(1)} * uPixel * grow - ${ONE_CHILD_RING_WIDTH.toFixed(5)} * ringScale);
			ringOuter = ringInner + extra * ringScale + minimum;
		}
		// Room all round for the smoothed edge
		float outer = max(core * reach, ringOuter * ringReach / ringScale);
		// Room for the border too, which a vertex without a ring has outside it
		outer += ${BORDER_PIXELS.toFixed(1)} * uPixel;
		float haloOuter = outer + (${HALO_GAP_PIXELS.toFixed(1)} + ${HALO_PIXELS.toFixed(1)}) * uPixel;
		float extent = (max(max(instanceHover, instanceSelected), instanceHighlight) > 0.5 ? haloOuter : outer) + 1.5 * uPixel;
#ifdef SHADOW
		// Room for the shadow too, which is larger for the selected
		extent += ${SHADOW_PIXELS.toFixed(1)} * uPixel
			* (instanceSelected > 0.5 ? ${SELECTED_SHADOW_SCALE.toFixed(2)} : 1.0);
#endif
		vLocal = position.xy * extent;
		// The same point in a frame that turns with the vertex, whose y axis points
		// to its rudder, which is the way its label faces. A shape is drawn in it.
		vec2 toward = instanceRudder - instanceCenter;
		float away = length(toward);
		vec2 up = away > 1e-6 ? toward / away : vec2(0.0, 1.0);
		vTurned = vec2(dot(vLocal, vec2(up.y, -up.x)), dot(vLocal, up));
		vCore = size;
		vShape = instanceShape;
		vStroke = ${TRACK_STROKE_PIXELS.toFixed(1)} * uPixel;
		vRingInner = ringInner;
		vRingOuter = ringOuter;
		vHover = instanceHover;
		vSelected = instanceSelected;
		vHighlight = instanceHighlight;
		vColor = instanceColor;
		vec2 world = instanceCenter + vLocal;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 0.0, 1.0);
	}
`;

const FRAGMENT_SHADER = /* glsl */ `
	uniform float uPixel;

	varying vec2 vLocal;
	varying vec2 vTurned;
	varying float vCore;
	varying float vShape;
	varying float vStroke;
	varying float vRingInner;
	varying float vRingOuter;
	varying float vHover;
	varying float vSelected;
	varying float vHighlight;
	varying vec3 vColor;

	// How far a point is from the edge of an equilateral triangle that points up,
	// with sides of 2r, and is negative inside
	float triangle(vec2 p, float r) {
		const float k = 1.7320508;
		p.x = abs(p.x) - r;
		p.y = p.y + r / k;
		if (p.x + k * p.y > 0.0) {
			p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
		}
		p.x -= clamp(p.x, -2.0 * r, 0.0);
		return -length(p) * sign(p.y);
	}

	// How far a point is from the edge of a five-pointed star, with a point up,
	// whose points reach r out, and is negative inside
	float star(vec2 p, float r) {
		const vec2 k1 = vec2(0.809016994375, -0.587785252292);
		const vec2 k2 = vec2(-0.809016994375, -0.587785252292);
		p.x = abs(p.x);
		p -= 2.0 * max(dot(k1, p), 0.0) * k1;
		p -= 2.0 * max(dot(k2, p), 0.0) * k2;
		p.x = abs(p.x);
		p.y -= r;
		vec2 ba = ${STAR_WAIST.toFixed(3)} * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
		float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
		return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
	}

	// How far a point is from the edge of the vertex's shape, of a size that makes
	// it as big as a circle of that radius would weigh, and is negative inside
	float shapeDistance(float size) {
		if (abs(vShape - ${SHAPE_SQUARE.toFixed(1)}) < 0.5) {
			return max(abs(vTurned.x), abs(vTurned.y)) - size;
		}
		if (abs(vShape - ${SHAPE_TRIANGLE.toFixed(1)}) < 0.5) {
			return triangle(vTurned, size);
		}
		if (abs(vShape - ${SHAPE_STAR.toFixed(1)}) < 0.5) {
			return star(vTurned, size);
		}
		return length(vLocal) - size;
	}

	// The same, for a ring or a halo, which follows the shape's outline but for a
	// star's, which it rings with a circle
	float outlineDistance(float size) {
		if (abs(vShape - ${SHAPE_STAR.toFixed(1)}) < 0.5) {
			return length(vLocal) - size;
		}
		return shapeDistance(size);
	}

	void main() {
		// About a pixel, in world units, here
		float w = max(fwidth(length(vLocal)), 1e-6);
		// How far in or out of the shape this is, in world units
		float solid = shapeDistance(vCore);
#ifdef SHADOW
		// The shadow: dark right at the vertex's outline, which is its ring's if it
		// has one, or the black border's if not, and fading out from there
		float silhouette = vRingOuter > 0.0
			? outlineDistance(vRingOuter)
			: solid - ${BORDER_PIXELS.toFixed(1)} * uPixel;
		// Selected, hovered or not, it is in the vertex's color, and wider
		bool tinted = vSelected > 0.5;
		float shadowReach = ${SHADOW_PIXELS.toFixed(1)} * (tinted ? ${SELECTED_SHADOW_SCALE.toFixed(2)} : 1.0);
		float shadow = (tinted ? ${SELECTED_SHADOW_OPACITY.toFixed(2)} : ${SHADOW_OPACITY.toFixed(2)})
			* (1.0 - smoothstep(0.0, shadowReach * uPixel, silhouette));
#ifdef SHADOW_ONLY
		if (shadow < 0.004) {
			discard;
		}
		if (tinted) {
			gl_FragColor = vec4(vColor, 1.0);
			#include <colorspace_fragment>
			gl_FragColor = vec4(gl_FragColor.rgb * shadow, shadow);
			return;
		}
		gl_FragColor = vec4(0.0, 0.0, 0.0, shadow);
		return;
#endif
#endif
		float sd = solid;
		if (abs(vShape - ${SHAPE_HOLLOW_CIRCLE.toFixed(1)}) < 0.5) {
			// Only the outline, which runs inward from the circle's edge
			sd = abs(solid + 0.5 * vStroke) - 0.5 * vStroke;
		}
		float alpha = 1.0 - smoothstep(-0.5 * w, 0.5 * w, sd);
		// Solid black: out to the border from the whole shape, which is also what
		// fills a track's hollow, and out to the ring where there is one
		float border = ${BORDER_PIXELS.toFixed(1)} * uPixel;
		float black = 1.0 - smoothstep(border - 0.5 * w, border + 0.5 * w, solid);
		if (vRingOuter > 0.0) {
			// The same shape, larger: from the ring's inner size out to its outer
			float inner = outlineDistance(vRingInner);
			float outer = outlineDistance(vRingOuter);
			float ring = smoothstep(-0.5 * w, 0.5 * w, inner)
				* (1.0 - smoothstep(-0.5 * w, 0.5 * w, outer));
			// Solid when hovered, highlighted or selected, see-through otherwise
			float ringAlpha = max(max(vHover, vSelected), vHighlight) > 0.5 ? 1.0 : ${RING_OPACITY.toFixed(2)};
			alpha = max(alpha, ring * ringAlpha);
			black = max(black, 1.0 - smoothstep(-0.5 * w, 0.5 * w, inner));
		}
		if (max(max(vHover, vSelected), vHighlight) > 0.5) {
			// A halo, in the vertex's own color, a little way out from it, and
			// following its outline: its ring's if it has one
			float edge = outlineDistance(max(vCore, vRingOuter));
			// Right outside the border, with no gap, if the shape has no ring, and a
			// gap out from the ring if it has
			float from = vRingOuter > 0.0 ? ${HALO_GAP_PIXELS.toFixed(1)} * uPixel : border;
			float to = from + ${HALO_PIXELS.toFixed(1)} * uPixel;
			float halo = smoothstep(from - 0.5 * w, from + 0.5 * w, edge)
				* (1.0 - smoothstep(to - 0.5 * w, to + 0.5 * w, edge));
			// Solid, whether under the cursor, highlighted or selected
			alpha = max(alpha, halo);
		}
		// The color over the black
		float covered = alpha + black * (1.0 - alpha);
#ifdef SHADOW
		// Under the vertex, in black, which adds opacity and no color
		float shadowAdded = shadow * (1.0 - covered);
		covered = covered + shadowAdded;
		// A tinted shadow brings color too, which is the vertex's
		float tint = tinted ? shadowAdded : 0.0;
#else
		float tint = 0.0;
#endif
		if (covered < 0.004) {
			discard;
		}
		gl_FragColor = vec4(vColor, 1.0);
		#include <colorspace_fragment>
		// Premultiplied, as the canvas is transparent and the page shows through:
		// black adds opacity and no color
		gl_FragColor = vec4(gl_FragColor.rgb * (alpha + tint), covered);
	}
`;

/** Two triangles that make a square from -1 to 1 */
const CORNERS = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
const CORNER_INDEX = [0, 1, 2, 0, 2, 3];

/**
 * The vertices, each a circle with a ring around it if it has children, and all
 * of them drawn in one call. A circle is a square that a shader cuts round, so
 * it is smooth at any zoom.
 *
 * The positions the GPU reads are the layout's own buffer, which the simulation
 * rewrites each tick.
 */
export class VertexLayer implements GraphLayer {
	readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
	/**
	 * A second draw of the same vertices, after the first, that keeps only those
	 * with a halo, so they appear over all the others
	 */
	readonly top: Mesh<InstancedBufferGeometry, ShaderMaterial>;
	/**
	 * The shadows of all the vertices, drawn after the edges and before any vertex,
	 * so they fall on the edges but not on the vertices
	 */
	readonly shadow: Mesh<InstancedBufferGeometry, ShaderMaterial>;
	#centers: InstancedBufferAttribute | undefined;
	#rudders: InstancedBufferAttribute | undefined;
	#hover: InstancedBufferAttribute | undefined;
	#hovered = -1;
	#hoveredEdge = -1;
	/** The ends of each edge, for the halos of an edge's own vertices */
	#edges: Layout["edges"] = [];
	#highlight: InstancedBufferAttribute | undefined;
	#highlightedVertices: readonly number[] = [];
	#selected: InstancedBufferAttribute | undefined;
	readonly #scene: Scene;

	constructor(scene: Scene) {
		this.#scene = scene;
		const makeMaterial = (defines: Record<string, string>) =>
			new ShaderMaterial({
				defines,
				depthTest: false,
				depthWrite: false,
				fragmentShader: FRAGMENT_SHADER,
				premultipliedAlpha: true,
				side: DoubleSide,
				transparent: true,
				uniforms: { uPixel: { value: 1 } },
				vertexShader: VERTEX_SHADER,
			});
		const geometry = new InstancedBufferGeometry();
		// Otherwise it is unlimited, and draws before there is anything to draw
		geometry.instanceCount = 0;
		this.mesh = new Mesh(geometry, makeMaterial({}));
		// The ones drawn over the others bring their own shadow, which falls on the
		// vertices they are over
		this.top = new Mesh(
			geometry,
			makeMaterial({ ACTIVE_ONLY: "", SHADOW: "" }),
		);
		this.shadow = new Mesh(
			geometry,
			makeMaterial({ SHADOW: "", SHADOW_ONLY: "" }),
		);
		for (const mesh of [this.shadow, this.mesh, this.top]) {
			// The geometry knows nothing of where its instances are
			mesh.frustumCulled = false;
			trackPixelSize(mesh);
			mesh.renderOrder = RENDER_ORDER;
			scene.add(mesh);
		}
		// Still before the labels, and after the first draw
		this.top.renderOrder = RENDER_ORDER + 0.5;
		this.shadow.renderOrder = RENDER_ORDER - 0.5;
	}

	/** How many vertices are drawn */
	get count(): number {
		return this.mesh.geometry.instanceCount;
	}

	dispose(): void {
		this.#scene.remove(this.shadow, this.mesh, this.top);
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
		this.top.material.dispose();
		this.shadow.material.dispose();
	}

	setLayout(layout: Layout): void {
		const count = layout.vertexIds.length;
		const geometry = new InstancedBufferGeometry();
		geometry.setAttribute("position", new Float32BufferAttribute(CORNERS, 3));
		geometry.setIndex(CORNER_INDEX);
		this.#centers = new InstancedBufferAttribute(layout.vertices, 2);
		this.#centers.setUsage(DynamicDrawUsage);
		geometry.setAttribute("instanceCenter", this.#centers);
		this.#rudders = new InstancedBufferAttribute(layout.rudders, 2);
		this.#rudders.setUsage(DynamicDrawUsage);
		geometry.setAttribute("instanceRudder", this.#rudders);
		geometry.setAttribute(
			"instanceRadius",
			new InstancedBufferAttribute(layout.radii, 1),
		);
		geometry.setAttribute(
			"instanceRing",
			new InstancedBufferAttribute(
				Float32Array.from(layout.childCounts, (n) => (n > 0 ? 1 : 0)),
				1,
			),
		);
		geometry.setAttribute(
			"instanceColor",
			new InstancedBufferAttribute(vertexColors(layout.distances), 3),
		);
		geometry.setAttribute(
			"instanceShape",
			new InstancedBufferAttribute(Float32Array.from(layout.shapes), 1),
		);
		this.#hover = new InstancedBufferAttribute(new Float32Array(count), 1);
		geometry.setAttribute("instanceHover", this.#hover);
		this.#hovered = -1;
		this.#hoveredEdge = -1;
		this.#edges = layout.edges;
		this.#selected = new InstancedBufferAttribute(new Float32Array(count), 1);
		geometry.setAttribute("instanceSelected", this.#selected);
		this.#highlight = new InstancedBufferAttribute(new Float32Array(count), 1);
		geometry.setAttribute("instanceHighlight", this.#highlight);
		this.#highlightedVertices = [];
		geometry.instanceCount = count;
		this.mesh.geometry.dispose();
		this.mesh.geometry = geometry;
		this.top.geometry = geometry;
		this.shadow.geometry = geometry;
	}

	/** Put a halo round one vertex, by its place in the layout, or none with -1 */
	setHovered(index: number): void {
		this.#hovered = index;
		this.#applyHover();
	}

	/** Put a halo round both ends of an edge, by its place in the layout, or none with -1 */
	setHoveredEdge(index: number): void {
		this.#hoveredEdge = index;
		this.#applyHover();
	}

	#applyHover(): void {
		if (this.#hover) {
			this.#mark(this.#hover, this.#hovered, this.#hoveredEdge);
		}
	}

	/** Mark a vertex and the two ends of an edge, and no others, as 1; -1 is none */
	#mark(attribute: InstancedBufferAttribute, vertex: number, edge: number) {
		const array = attribute.array as Float32Array;
		array.fill(0);
		if (vertex >= 0 && vertex < array.length) {
			array[vertex] = 1;
		}
		const ends = this.#edges[edge];
		if (ends) {
			for (const end of [ends.source, ends.target]) {
				if (end >= 0 && end < array.length) {
					array[end] = 1;
				}
			}
		}
		attribute.needsUpdate = true;
	}

	/** Put a halo, as under the cursor, round each of some vertices, by place in the layout */
	setHighlighted(vertices: readonly number[]): void {
		if (!this.#highlight) {
			return;
		}
		const highlight = this.#highlight.array as Float32Array;
		highlight.fill(0);
		this.#highlightedVertices = vertices.filter(
			(vertex) => vertex >= 0 && vertex < highlight.length,
		);
		for (const vertex of this.#highlightedVertices) {
			highlight[vertex] = 1;
		}
		this.#highlight.needsUpdate = true;
	}

	/**
	 * Put a lasting halo round a vertex, or round both ends of an edge, by place in
	 * the layout, each -1 for none
	 */
	setSelected(vertex: number, edge = -1): void {
		if (this.#selected) {
			this.#mark(this.#selected, vertex, edge);
		}
	}

	update(): void {
		if (this.#centers) {
			this.#centers.needsUpdate = true;
		}
		if (this.#rudders) {
			this.#rudders.needsUpdate = true;
		}
	}
}
