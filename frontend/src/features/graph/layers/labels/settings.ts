/**
 * How labels are faded, in one place to be adjusted.
 *
 * Every label on the screen is drawn. Those that fit, without covering a more
 * important one, are fully opaque; the rest are faded to the minimum, which is
 * how much they show of the pile they would otherwise make.
 */

/**
 * The opacity of a label that has no room, from 0, which is invisible, to 1,
 * which is no fading at all
 */
export const MIN_LABEL_OPACITY = 0.12;

/** Frames that a label takes to fade all the way from the minimum to opaque, or back */
export const FADE_FRAMES = 25;

/**
 * Fewest frames between choosing which labels have room, once the graph or the
 * camera has moved. A greater number makes labels steadier as things move, and
 * slower to follow them.
 */
export const RELAYOUT_FRAMES = 50;

/** How far the camera must move, in pixels, or the zoom change, as a ratio, to choose again */
export const VIEW_MOVE_PIXELS = 12;
export const VIEW_ZOOM_RATIO = 0.08;
