/**
 * Where the camera is looking: the world point at the middle of the screen, and
 * how many pixels a unit of the world covers.
 */
export interface View {
	/** Pixels per world unit */
	zoom: number;
	x: number;
	y: number;
}

export interface Bounds {
	maxX: number;
	maxY: number;
	minX: number;
	minY: number;
}

export const MIN_ZOOM = 0.01;
export const MAX_ZOOM = 8;
/** Pixels to leave around whatever is fitted */
export const FIT_PADDING = 64;

/**
 * The box around circles whose centers are the x,y pairs in ``positions``.
 * Undefined if there are none.
 */
export const boundsOf = (
	positions: Float32Array,
	radii?: Float32Array,
): Bounds | undefined => {
	if (positions.length === 0) {
		return undefined;
	}
	const bounds = {
		maxX: -Infinity,
		maxY: -Infinity,
		minX: Infinity,
		minY: Infinity,
	};
	for (let i = 0; i < positions.length / 2; i++) {
		const r = radii?.[i] ?? 0;
		const x = positions[2 * i];
		const y = positions[2 * i + 1];
		bounds.minX = Math.min(bounds.minX, x - r);
		bounds.maxX = Math.max(bounds.maxX, x + r);
		bounds.minY = Math.min(bounds.minY, y - r);
		bounds.maxY = Math.max(bounds.maxY, y + r);
	}
	return bounds;
};

const clamp = (value: number, low: number, high: number) =>
	Math.min(high, Math.max(low, value));

/**
 * The view that frames ``bounds`` in a viewport, with padding all round.
 *
 * ``"contain"`` shows all of it, fitting the tighter dimension. ``"cover"`` fits
 * the looser one, so that it fills the viewport and may spill over the other
 * dimension's edges.
 */
export const fitView = (
	bounds: Bounds,
	width: number,
	height: number,
	padding = FIT_PADDING,
	mode: "contain" | "cover" = "contain",
): View => {
	const w = Math.max(bounds.maxX - bounds.minX, 1e-6);
	const h = Math.max(bounds.maxY - bounds.minY, 1e-6);
	const pick = mode === "cover" ? Math.max : Math.min;
	const zoom = pick(
		Math.max(width - 2 * padding, 1) / w,
		Math.max(height - 2 * padding, 1) / h,
	);
	return {
		x: (bounds.minX + bounds.maxX) / 2,
		y: (bounds.minY + bounds.maxY) / 2,
		zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM),
	};
};

/**
 * Move a fraction of the way from one view to another. Zoom moves by ratio, so
 * that it feels the same whether zoomed far in or far out.
 */
export const easeView = (from: View, to: View, fraction: number): View => ({
	x: from.x + (to.x - from.x) * fraction,
	y: from.y + (to.y - from.y) * fraction,
	zoom: from.zoom * (to.zoom / from.zoom) ** fraction,
});

/** Whether two views are close enough to be the same to the eye */
export const viewsMatch = (a: View, b: View): boolean =>
	Math.abs(a.x - b.x) * a.zoom < 0.25 &&
	Math.abs(a.y - b.y) * a.zoom < 0.25 &&
	Math.abs(Math.log(a.zoom / b.zoom)) < 0.002;

/** The world point that a point on the screen shows, as pixels from the viewport's top left. */
export const screenToWorld = (
	view: View,
	width: number,
	height: number,
	px: number,
	py: number,
): { x: number; y: number } => ({
	x: view.x + (px - width / 2) / view.zoom,
	y: view.y + (py - height / 2) / view.zoom,
});

/**
 * Zoom by a factor, keeping the world point under a point on the screen where it
 * is, as when zooming with the cursor over something. The zoom is limited.
 */
export const zoomAt = (
	view: View,
	width: number,
	height: number,
	px: number,
	py: number,
	factor: number,
): View => {
	const zoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
	const world = screenToWorld(view, width, height, px, py);
	return {
		x: world.x - (px - width / 2) / zoom,
		y: world.y - (py - height / 2) / zoom,
		zoom,
	};
};

/** Move the view, as when the world is dragged by some pixels. */
export const panBy = (view: View, dx: number, dy: number): View => ({
	x: view.x - dx / view.zoom,
	y: view.y - dy / view.zoom,
	zoom: view.zoom,
});
