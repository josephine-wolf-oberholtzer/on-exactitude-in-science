import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three";

/** Where a label is in the atlas, and how big it is on the screen */
export interface AtlasEntry {
	/** In CSS pixels */
	height: number;
	/** Texture coordinates of the label's top left, and its bottom right. The texture's v runs up. */
	u0: number;
	u1: number;
	v0: number;
	v1: number;
	/** In CSS pixels */
	width: number;
}

export interface AtlasOptions {
	/** Make the canvas. For tests, which have no canvas to make. */
	createCanvas?: (width: number, height: number) => HTMLCanvasElement;
	fontFamily?: string;
	/** Bitmap pixels for each CSS pixel */
	scale?: number;
}

/** Of the text, in CSS pixels */
export const FONT_SIZE = 13;
/** Room round the text for its outline, in CSS pixels */
export const PADDING = 3;
/** Of a label, with its padding, in CSS pixels */
export const LABEL_HEIGHT = 20;
/** Longest text is cut to fit this, with an ellipsis, in CSS pixels */
export const MAX_TEXT_WIDTH = 220;
/** Of the atlas, in bitmap pixels, at a scale of 1. At greater scales, it is larger, to hold as many labels. */
export const ATLAS_SIZE = 2048;
/**
 * Of an icon's glyph, without its outline or halo, in CSS pixels. Its cell is
 * ``LABEL_HEIGHT`` square, which leaves 3 pixels round it for those.
 */
export const ICON_GLYPH = 14;
/** What an icon's path is drawn in, as in the Material icons */
const ICON_VIEWBOX = 24;
/** The part of the atlas that labels can be counted on to fill, given the room lost at the end of each row */
const USABLE = 0.75;

const defaultCreateCanvas = (width: number, height: number) => {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return canvas;
};

/**
 * Names, drawn by the browser into one big texture, to be shown as labels. The
 * browser lays the text out, so that any script is shown as it should be, and
 * the texture is drawn at its own pixel size, so it is sharp.
 *
 * Labels are packed in rows, and each is drawn once, when first wanted. When the
 * texture is full it is started over, which is counted by ``generation``, for
 * whoever has kept coordinates to know that they are no longer good.
 */
export class LabelAtlas {
	/** Changes whenever the atlas is cleared, and all coordinates are lost */
	generation = 0;
	/** Whether anything was drawn since the texture was last uploaded */
	dirty = false;
	/** Of the atlas, in bitmap pixels, each way */
	readonly dimension: number;
	readonly texture: CanvasTexture;
	readonly #canvas: HTMLCanvasElement;
	readonly #context: CanvasRenderingContext2D;
	readonly #entries = new Map<string, AtlasEntry>();
	readonly #font: string;
	#rowHeight = 0;
	readonly #scale: number;
	/** What is shown for a name, which may be cut short, and how wide */
	readonly #shown = new Map<string, { text: string; width: number }>();
	#x = 0;
	#y = 0;

	constructor({
		createCanvas = defaultCreateCanvas,
		fontFamily = "sans-serif",
		scale = 1,
	}: AtlasOptions = {}) {
		this.#scale = scale;
		this.dimension = ATLAS_SIZE * scale;
		this.#font = `${FONT_SIZE * scale}px ${fontFamily}`;
		this.#canvas = createCanvas(this.dimension, this.dimension);
		const context = this.#canvas.getContext("2d");
		if (!context) {
			throw new Error("Could not make a 2D canvas for labels");
		}
		this.#context = context;
		this.#rowHeight = Math.ceil(LABEL_HEIGHT * scale);
		this.texture = new CanvasTexture(this.#canvas);
		this.texture.colorSpace = SRGBColorSpace;
		// Sharp: a label is drawn at the size it has here
		this.texture.minFilter = LinearFilter;
		this.texture.magFilter = LinearFilter;
		this.texture.generateMipmaps = false;
	}

	/** Number of labels drawn */
	get size(): number {
		return this.#entries.size;
	}

	clear(): void {
		this.#entries.clear();
		this.#context.clearRect(0, 0, this.dimension, this.dimension);
		this.#x = 0;
		this.#y = 0;
		this.generation += 1;
		this.dirty = true;
	}

	dispose(): void {
		this.texture.dispose();
		this.#entries.clear();
	}

	/**
	 * The label for a name, drawn if it was not. If the atlas has no room it is
	 * cleared first, and then whatever was drawn before is gone.
	 */
	get(name: string): AtlasEntry {
		const cached = this.#entries.get(name);
		if (cached) {
			return cached;
		}
		const { text, width } = this.#prepare(name);
		return this.#place(name, width, (x, y) => this.#draw(text, x, y));
	}

	/**
	 * An icon, drawn from a Material icon's path, in white with the outline that
	 * labels have. Its entry is ``LABEL_HEIGHT`` square, and the glyph in it is
	 * ``ICON_GLYPH`` wide, in the middle. Like a label, it is gone if the atlas is
	 * cleared.
	 */
	icon(name: string, path: string, { halo = false } = {}): AtlasEntry {
		const key = `\u0000icon:${halo ? "halo:" : ""}${name}`;
		return (
			this.#entries.get(key) ??
			this.#place(key, LABEL_HEIGHT, (x, y) => this.#drawIcon(path, x, y, halo))
		);
	}

	/** Room for a label that wide, and the entry for it, once ``draw`` has put it there */
	#place(
		key: string,
		width: number,
		draw: (x: number, y: number) => void,
	): AtlasEntry {
		const bitmapWidth = Math.ceil(width * this.#scale);
		if (this.#x + bitmapWidth > this.dimension) {
			this.#x = 0;
			this.#y += this.#rowHeight;
		}
		if (this.#y + this.#rowHeight > this.dimension) {
			this.clear();
		}
		const x = this.#x;
		const y = this.#y;
		this.#x += bitmapWidth;
		draw(x, y);
		const entry = {
			height: LABEL_HEIGHT,
			u0: x / this.dimension,
			u1: (x + bitmapWidth) / this.dimension,
			v0: 1 - y / this.dimension,
			v1: 1 - (y + this.#rowHeight) / this.dimension,
			width,
		};
		this.#entries.set(key, entry);
		this.dirty = true;
		return entry;
	}

	#drawIcon(path: string, x: number, y: number, halo: boolean): void {
		const context = this.#context;
		const s = this.#scale;
		const unit = (ICON_GLYPH * s) / ICON_VIEWBOX;
		context.save();
		context.translate(
			x + ((LABEL_HEIGHT - ICON_GLYPH) / 2) * s,
			y + ((LABEL_HEIGHT - ICON_GLYPH) / 2) * s,
		);
		context.scale(unit, unit);
		const shape = new Path2D(path);
		context.lineJoin = "round";
		if (halo) {
			// A white ring just outside the outline, 5 pixels wide, so 1 pixel shows
			context.lineWidth = (5 * s) / unit;
			context.strokeStyle = "#ffffff";
			context.stroke(shape);
		}
		// The labels' outline, 3 pixels wide, in the path's units
		context.lineWidth = (3 * s) / unit;
		context.strokeStyle = "rgba(0, 0, 0, 0.85)";
		context.fillStyle = "#ffffff";
		context.stroke(shape);
		context.fill(shape);
		context.restore();
	}

	/**
	 * How many of these names, from the first, can be in the atlas all at once. Past
	 * that, drawing one would clear the atlas, and the labels would be drawn again
	 * with every frame.
	 */
	fit(names: ArrayLike<string>): number {
		let area = 0;
		const room = this.dimension * this.dimension * USABLE;
		for (let i = 0; i < names.length; i++) {
			area += Math.ceil(this.measure(names[i]) * this.#scale) * this.#rowHeight;
			if (area > room) {
				return i;
			}
		}
		return names.length;
	}

	/** How wide the label for a name is, in CSS pixels, without drawing it */
	measure(name: string): number {
		return this.#prepare(name).width;
	}

	#draw(text: string, x: number, y: number): void {
		const context = this.#context;
		const s = this.#scale;
		context.font = this.#font;
		context.textBaseline = "middle";
		context.lineJoin = "round";
		context.lineWidth = 3 * s;
		// A dark outline under light text, to be read over anything
		context.strokeStyle = "rgba(0, 0, 0, 0.85)";
		context.fillStyle = "#ffffff";
		const tx = x + PADDING * s;
		const ty = y + this.#rowHeight / 2;
		context.strokeText(text, tx, ty);
		context.fillText(text, tx, ty);
	}

	/** The text to show for a name, cut to fit, and the width of the whole label */
	#prepare(name: string): { text: string; width: number } {
		const known = this.#shown.get(name);
		if (known) {
			return known;
		}
		const context = this.#context;
		context.font = this.#font;
		const s = this.#scale;
		const limit = MAX_TEXT_WIDTH * s;
		let text = name;
		let measured = context.measureText(text).width;
		if (measured > limit) {
			// Longest start that fits, with an ellipsis after
			let low = 0;
			let high = name.length;
			while (low < high) {
				const mid = Math.ceil((low + high) / 2);
				if (context.measureText(`${name.slice(0, mid)}…`).width <= limit) {
					low = mid;
				} else {
					high = mid - 1;
				}
			}
			text = `${name.slice(0, low)}…`;
			measured = context.measureText(text).width;
		}
		const prepared = { text, width: measured / s + 2 * PADDING };
		this.#shown.set(name, prepared);
		return prepared;
	}
}
