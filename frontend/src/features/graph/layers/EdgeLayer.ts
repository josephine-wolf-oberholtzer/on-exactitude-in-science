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
import { vertexColors } from "./colors";
import { trackPixelSize } from "./pixelSize";
import { SELECTED_OPACITY } from "./settings";

/** Pieces that each curve is cut into */
export const SEGMENTS = 16;
/** Width of every edge on the screen, however far in or out */
export const LINE_PIXELS = 1.25;
/**
 * Edges are dim, but for those of the hovered vertex, which are solid, and what is
 * selected, which is a little less so
 */
export const DIM_OPACITY = 0.2;
export const ACTIVE_OPACITY = 1;
/** Drawn before the vertices, so under them */
export const RENDER_ORDER = 0;

const VERTEX_SHADER = /* glsl */ `
	uniform float uPixel;

	attribute float instanceActive;
	attribute float instanceSelected;
	// Where the edge starts and ends: x0, y0, x1, y1
	attribute vec4 instanceEnds;
	attribute vec2 instanceControl;
	attribute vec3 instanceColorA;
	attribute vec3 instanceColorB;

	varying float vSide;
	varying float vActive;
	varying float vSelected;
	varying vec3 vColor;

	void main() {
		// The geometry is a strip: x is how far along the curve, y is which side of it
		float t = position.x;
		float side = position.y;
		vec2 p0 = instanceEnds.xy;
		vec2 p1 = instanceEnds.zw;
		vec2 c = instanceControl;
		float s = 1.0 - t;
		// A quadratic Bézier curve, which is p0 to p1 and bends toward c
		vec2 point = s * s * p0 + 2.0 * s * t * c + t * t * p1;
		vec2 tangent = 2.0 * s * (c - p0) + 2.0 * t * (p1 - c);
		float len = max(length(tangent), 1e-9);
		vec2 normal = vec2(-tangent.y, tangent.x) / len;
		// Room on each side for the smoothed edge
		float halfWidth = ${LINE_PIXELS.toFixed(3)} * 0.5 * uPixel + uPixel;
		vSide = side * halfWidth / uPixel;
		vActive = instanceActive;
		vSelected = instanceSelected;
		vColor = mix(instanceColorA, instanceColorB, t);
		vec2 world = point + normal * side * halfWidth;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 0.0, 1.0);
	}
`;

const FRAGMENT_SHADER = /* glsl */ `
	varying float vSide;
	varying float vActive;
	varying float vSelected;
	varying vec3 vColor;

	void main() {
		// How far from the middle of the line, in pixels
		float d = abs(vSide);
		float alpha = (1.0 - smoothstep(
			${(LINE_PIXELS / 2 - 0.5).toFixed(3)}, ${(LINE_PIXELS / 2 + 0.5).toFixed(3)}, d
		)) * (vActive > 0.5
			? ${ACTIVE_OPACITY.toFixed(2)}
			: vSelected > 0.5 ? ${SELECTED_OPACITY.toFixed(2)} : ${DIM_OPACITY.toFixed(2)});
		if (alpha < 0.004) {
			discard;
		}
		gl_FragColor = vec4(vColor, 1.0);
		#include <colorspace_fragment>
		gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
	}
`;

/**
 * A strip of ``SEGMENTS`` quads, for every edge to share. Its x is how far along
 * the curve a point is, from 0 to 1, and its y is which side: -1 or 1.
 */
const strip = (): InstancedBufferGeometry => {
	const geometry = new InstancedBufferGeometry();
	const positions: number[] = [];
	const index: number[] = [];
	for (let i = 0; i <= SEGMENTS; i++) {
		positions.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
		if (i < SEGMENTS) {
			const a = 2 * i;
			index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
		}
	}
	geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geometry.setIndex(index);
	// Otherwise it is unlimited, and draws before there is anything to draw
	geometry.instanceCount = 0;
	return geometry;
};

/**
 * The edges, each a quadratic Bézier curve that bends toward the edge's control
 * point, or a straight line for an alias, whatever its control point. All are drawn in one
 * call, and the curves are worked out on the GPU, from the three points of each.
 * Each fades from the color of the vertex at one end to the other's.
 *
 * Instanced attributes belong to one instance, so each edge's points are
 * gathered from the layout into its own buffers on every tick.
 */
export class EdgeLayer implements GraphLayer {
	readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
	#controls: InstancedBufferAttribute | undefined;
	#active: InstancedBufferAttribute | undefined;
	#hoveredEdge = -1;
	#highlightedEdges = new Set<number>();
	#hoveredVertex = -1;
	#selected: InstancedBufferAttribute | undefined;
	#ends: InstancedBufferAttribute | undefined;
	#layout: Layout | undefined;
	readonly #scene: Scene;

	constructor(scene: Scene) {
		this.#scene = scene;
		const material = new ShaderMaterial({
			depthTest: false,
			depthWrite: false,
			fragmentShader: FRAGMENT_SHADER,
			premultipliedAlpha: true,
			side: DoubleSide,
			transparent: true,
			uniforms: { uPixel: { value: 1 } },
			vertexShader: VERTEX_SHADER,
		});
		this.mesh = new Mesh(strip(), material);
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = RENDER_ORDER;
		trackPixelSize(this.mesh);
		scene.add(this.mesh);
	}

	/** How many edges are drawn */
	get count(): number {
		return this.mesh.geometry.instanceCount;
	}

	dispose(): void {
		this.#scene.remove(this.mesh);
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}

	setLayout(layout: Layout): void {
		const { edges } = layout;
		const geometry = strip();
		const colors = vertexColors(layout.distances);
		const colorsA = new Float32Array(edges.length * 3);
		const colorsB = new Float32Array(edges.length * 3);
		edges.forEach(({ source, target }, i) => {
			colorsA.set(colors.subarray(3 * source, 3 * source + 3), 3 * i);
			colorsB.set(colors.subarray(3 * target, 3 * target + 3), 3 * i);
		});
		this.#ends = new InstancedBufferAttribute(
			new Float32Array(edges.length * 4),
			4,
		);
		this.#controls = new InstancedBufferAttribute(
			new Float32Array(edges.length * 2),
			2,
		);
		this.#ends.setUsage(DynamicDrawUsage);
		this.#controls.setUsage(DynamicDrawUsage);
		geometry.setAttribute("instanceEnds", this.#ends);
		geometry.setAttribute("instanceControl", this.#controls);
		geometry.setAttribute(
			"instanceColorA",
			new InstancedBufferAttribute(colorsA, 3),
		);
		geometry.setAttribute(
			"instanceColorB",
			new InstancedBufferAttribute(colorsB, 3),
		);
		this.#active = new InstancedBufferAttribute(
			new Float32Array(edges.length),
			1,
		);
		geometry.setAttribute("instanceActive", this.#active);
		this.#selected = new InstancedBufferAttribute(
			new Float32Array(edges.length),
			1,
		);
		geometry.setAttribute("instanceSelected", this.#selected);
		geometry.instanceCount = edges.length;
		this.mesh.geometry.dispose();
		this.mesh.geometry = geometry;
		this.#layout = layout;
		this.#hoveredEdge = -1;
		this.#hoveredVertex = -1;
		this.#highlightedEdges = new Set();
		this.update(layout);
	}

	/**
	 * Make solid the edges of one vertex, by its place in the layout, leaving the
	 * rest dim. With -1, none are solid for it.
	 */
	setHovered(index: number): void {
		this.#hoveredVertex = index;
		this.#markActive();
	}

	/** Make one edge solid, by its place in the layout, or with -1 none. */
	setHoveredEdge(index: number): void {
		this.#hoveredEdge = index;
		this.#markActive();
	}

	/** Make solid, as under the cursor, each of some edges, by place in the layout */
	setHighlighted(_vertices: readonly number[], edges: readonly number[]): void {
		this.#highlightedEdges = new Set(edges);
		this.#markActive();
	}

	/** Solid are the edges of the hovered vertex, the hovered edge, and the highlighted */
	#markActive(): void {
		if (!this.#active || !this.#layout) {
			return;
		}
		const vertex = this.#hoveredVertex;
		const active = this.#active.array as Float32Array;
		this.#layout.edges.forEach(({ source, target }, i) => {
			active[i] =
				i === this.#hoveredEdge ||
				this.#highlightedEdges.has(i) ||
				(vertex >= 0 && (source === vertex || target === vertex))
					? 1
					: 0;
		});
		this.#active.needsUpdate = true;
	}

	/**
	 * Draw a selection a little less than solid: the edges of a selected vertex, or
	 * a selected edge, each by its place in the layout, or -1 for none.
	 */
	setSelected(vertex: number, edge: number): void {
		if (!this.#selected || !this.#layout) {
			return;
		}
		const selected = this.#selected.array as Float32Array;
		this.#layout.edges.forEach(({ source, target }, i) => {
			selected[i] =
				i === edge || (vertex >= 0 && (source === vertex || target === vertex))
					? 1
					: 0;
		});
		this.#selected.needsUpdate = true;
	}

	update(layout: Layout): void {
		if (!this.#ends || !this.#controls) {
			return;
		}
		const { controls, edges, vertices } = layout;
		const ends = this.#ends.array as Float32Array;
		const bends = this.#controls.array as Float32Array;
		for (let i = 0; i < edges.length; i++) {
			const edge = edges[i];
			const x0 = vertices[2 * edge.source];
			const y0 = vertices[2 * edge.source + 1];
			const x1 = vertices[2 * edge.target];
			const y1 = vertices[2 * edge.target + 1];
			ends[4 * i] = x0;
			ends[4 * i + 1] = y0;
			ends[4 * i + 2] = x1;
			ends[4 * i + 3] = y1;
			if (edge.alias) {
				// With its control point halfway between, a curve is a straight line
				bends[2 * i] = (x0 + x1) / 2;
				bends[2 * i + 1] = (y0 + y1) / 2;
			} else {
				bends[2 * i] = controls[2 * edge.control];
				bends[2 * i + 1] = controls[2 * edge.control + 1];
			}
		}
		this.#ends.needsUpdate = true;
		this.#controls.needsUpdate = true;
	}
}
