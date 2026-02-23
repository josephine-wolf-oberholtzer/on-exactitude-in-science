import { OrthographicCamera, Scene, WebGLRenderer } from "three";
import type { View } from "./view";

export interface GraphRendererOptions {
	/**
	 * Called before each frame is drawn, to advance whatever is animating. Return
	 * true to be called again for the next frame, or false to let the renderer go
	 * idle until something asks for a frame.
	 */
	onFrame?: () => boolean;
	/** Called when the size of the container changes */
	onResize?: (width: number, height: number) => void;
}

const MAX_PIXEL_RATIO = 2;

/**
 * A three.js scene seen through a 2D camera, which fills a container element and
 * draws only when asked to.
 *
 * World space has x to the right and y *down*, as the simulation has it, and one
 * unit of z for each layer, with higher z in front. The camera's y is flipped to
 * match, which also flips the winding of triangles, so materials must be
 * double-sided.
 *
 * The renderer makes its own canvas in the container, and takes it away again on
 * ``dispose``. Reusing a canvas whose context was released would fail.
 */
export class GraphRenderer {
	readonly camera = new OrthographicCamera(-1, 1, -1, 1, -1000, 1000);
	readonly scene = new Scene();
	#disposed = false;
	#frame: number | undefined;
	#height = 0;
	readonly #observer: ResizeObserver | undefined;
	readonly #onFrame: () => boolean;
	readonly #onResize: ((width: number, height: number) => void) | undefined;
	readonly #renderer: WebGLRenderer;
	#view: View = { x: 0, y: 0, zoom: 1 };
	#width = 0;

	readonly #container: HTMLElement;

	constructor(container: HTMLElement, options: GraphRendererOptions = {}) {
		this.#container = container;
		this.#onFrame = options.onFrame ?? (() => false);
		this.#onResize = options.onResize;
		// Throws if no context can be made, before anything is added to the page
		this.#renderer = new WebGLRenderer({ alpha: true, antialias: true });
		this.#renderer.setClearColor(0x000000, 0);
		this.#renderer.setPixelRatio(
			Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO),
		);
		const canvas = this.#renderer.domElement;
		canvas.style.display = "block";
		canvas.style.height = "100%";
		canvas.style.width = "100%";
		// Gestures on the canvas are the graph's own, not the page's
		canvas.style.touchAction = "none";
		container.appendChild(canvas);
		if (typeof ResizeObserver !== "undefined") {
			this.#observer = new ResizeObserver(() => this.resize());
			this.#observer.observe(container);
		}
		// Not announced: whoever made the renderer has not finished making it
		this.#measure();
	}

	get canvas(): HTMLCanvasElement {
		return this.#renderer.domElement;
	}

	/** In CSS pixels */
	get height(): number {
		return this.#height;
	}

	get view(): View {
		return this.#view;
	}

	/** In CSS pixels */
	get width(): number {
		return this.#width;
	}

	dispose(): void {
		if (this.#disposed) {
			return;
		}
		this.#disposed = true;
		if (this.#frame !== undefined) {
			cancelAnimationFrame(this.#frame);
			this.#frame = undefined;
		}
		this.#observer?.disconnect();
		this.#renderer.dispose();
		this.#renderer.forceContextLoss();
		this.#renderer.domElement.remove();
	}

	/** Draw a frame now. Prefer ``requestRender``. */
	render(): void {
		if (this.#disposed || this.#width === 0 || this.#height === 0) {
			return;
		}
		this.#renderer.render(this.scene, this.camera);
	}

	/** Make the canvas match the container. Called when the container resizes. */
	resize(): void {
		if (this.#measure()) {
			this.#onResize?.(this.#width, this.#height);
			this.requestRender();
		}
	}

	/**
	 * Ask for a frame. Any number of requests before the next frame make one frame.
	 * The frame then repeats for as long as ``onFrame`` says to.
	 */
	requestRender(): void {
		if (this.#disposed || this.#frame !== undefined) {
			return;
		}
		this.#frame = requestAnimationFrame(() => {
			this.#frame = undefined;
			const again = this.#onFrame();
			this.render();
			if (again) {
				this.requestRender();
			}
		});
	}

	setView(view: View): void {
		this.#view = view;
		this.#applyView();
		this.requestRender();
	}

	/** Returns whether the size has changed. */
	#measure(): boolean {
		if (this.#disposed) {
			return false;
		}
		const { clientHeight: height, clientWidth: width } = this.#container;
		if (width === this.#width && height === this.#height) {
			return false;
		}
		this.#width = width;
		this.#height = height;
		this.#renderer.setSize(width, height, false);
		this.#applyView();
		return true;
	}

	#applyView(): void {
		const { x, y, zoom } = this.#view;
		const halfWidth = this.#width / 2 / zoom;
		const halfHeight = this.#height / 2 / zoom;
		this.camera.left = x - halfWidth;
		this.camera.right = x + halfWidth;
		// Swapped, so that y runs down the screen
		this.camera.top = y - halfHeight;
		this.camera.bottom = y + halfHeight;
		this.camera.updateProjectionMatrix();
	}
}
