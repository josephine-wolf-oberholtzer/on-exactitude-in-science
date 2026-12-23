/** A box on the screen, in pixels */
export interface Rect {
	maxX: number;
	maxY: number;
	minX: number;
	minY: number;
}

/**
 * The box around a label, on the screen. The label starts a little way from the
 * vertex, in the direction of its rudder, and reads along that direction, or
 * the opposite one where that would be upside down.
 *
 * @param x,y Where the vertex is, in pixels
 * @param dx,dy The unit vector from the vertex to its rudder
 * @param start How far from the vertex's center the label starts
 * @param width,height The label's size, in pixels
 */
export const labelRect = (
	x: number,
	y: number,
	dx: number,
	dy: number,
	start: number,
	width: number,
	height: number,
): Rect => {
	const flip = dx < 0;
	// The reading direction, and the one perpendicular to it
	const rx = flip ? -dx : dx;
	const ry = flip ? -dy : dy;
	const nx = -ry;
	const ny = rx;
	const px = x + dx * start;
	const py = y + dy * start;
	const u0 = flip ? -width : 0;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const u of [u0, u0 + width]) {
		for (const v of [-height / 2, height / 2]) {
			const cx = px + rx * u + nx * v;
			const cy = py + ry * u + ny * v;
			minX = Math.min(minX, cx);
			maxX = Math.max(maxX, cx);
			minY = Math.min(minY, cy);
			maxY = Math.max(maxY, cy);
		}
	}
	return { maxX, maxY, minX, minY };
};

const overlap = (a: Rect, b: Rect): boolean =>
	a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;

/**
 * The boxes that are taken, found by the cell of a grid that they touch, so that a
 * new one is only compared with its neighbors.
 */
export class Occupancy {
	readonly #cell: number;
	readonly #cells = new Map<number, Rect[]>();

	constructor(cell = 64) {
		this.#cell = cell;
	}

	insert(rect: Rect): void {
		for (const key of this.#keys(rect)) {
			const rects = this.#cells.get(key);
			if (rects) {
				rects.push(rect);
			} else {
				this.#cells.set(key, [rect]);
			}
		}
	}

	overlaps(rect: Rect): boolean {
		for (const key of this.#keys(rect)) {
			for (const other of this.#cells.get(key) ?? []) {
				if (overlap(rect, other)) {
					return true;
				}
			}
		}
		return false;
	}

	/** Take the place, if it is free. Returns whether it was. */
	tryInsert(rect: Rect): boolean {
		if (this.overlaps(rect)) {
			return false;
		}
		this.insert(rect);
		return true;
	}

	*#keys(rect: Rect): Generator<number> {
		const c = this.#cell;
		for (
			let i = Math.floor(rect.minX / c);
			i <= Math.floor(rect.maxX / c);
			i++
		) {
			for (
				let j = Math.floor(rect.minY / c);
				j <= Math.floor(rect.maxY / c);
				j++
			) {
				// Any pair of cells has its own number, for cells within a million of 0
				yield i * 2_000_003 + j;
			}
		}
	}
}

export interface ChooseOptions {
	/**
	 * Those that are always chosen, and before the rest, in this order: one, or a
	 * list, or -1 for none
	 */
	forced?: number | readonly number[];
	/** The most to choose */
	max: number;
	/** What was chosen last time, which is chosen again before anything new, so that labels do not flicker */
	previous?: ReadonlySet<number>;
}

/**
 * Pick the labels to show: those that fit on the screen without covering another,
 * in order of priority.
 *
 * @param order Every candidate, most wanted first
 * @param rectOf The box of a candidate on the screen, or null if it is off it
 */
export const chooseLabels = (
	order: ArrayLike<number>,
	rectOf: (index: number) => Rect | null,
	{ forced = -1, max, previous }: ChooseOptions,
): number[] => {
	const occupancy = new Occupancy();
	const chosen: number[] = [];
	const taken = new Set<number>();
	const consider = (index: number, force: boolean): void => {
		if (taken.has(index) || chosen.length >= max) {
			return;
		}
		const rect = rectOf(index);
		if (rect === null) {
			return;
		}
		if (force) {
			occupancy.insert(rect);
		} else if (!occupancy.tryInsert(rect)) {
			return;
		}
		taken.add(index);
		chosen.push(index);
	};
	for (const index of typeof forced === "number" ? [forced] : forced) {
		if (index >= 0) {
			consider(index, true);
		}
	}
	if (previous?.size) {
		for (let i = 0; i < order.length; i++) {
			if (previous.has(order[i])) {
				consider(order[i], false);
			}
		}
	}
	for (let i = 0; i < order.length && chosen.length < max; i++) {
		consider(order[i], false);
	}
	return chosen;
};
