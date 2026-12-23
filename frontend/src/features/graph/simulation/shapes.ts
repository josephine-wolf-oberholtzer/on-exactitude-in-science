/**
 * The shape that a vertex is drawn as, by its label. The numbers are what the
 * layout holds and the shader is given.
 */
export const SHAPE_CIRCLE = 0;
export const SHAPE_SQUARE = 1;
export const SHAPE_TRIANGLE = 2;
/** A small circle that is only an outline */
export const SHAPE_HOLLOW_CIRCLE = 3;
/** A five-pointed star */
export const SHAPE_STAR = 4;

/**
 * Companies are squares, artists triangles, masters stars, releases circles, and
 * tracks small hollow circles. What is not known is a circle.
 */
export const shapeOfLabel = (label: string): number => {
	switch (label) {
		case "company":
			return SHAPE_SQUARE;
		case "artist":
			return SHAPE_TRIANGLE;
		case "master":
			return SHAPE_STAR;
		case "track":
			return SHAPE_HOLLOW_CIRCLE;
		default:
			return SHAPE_CIRCLE;
	}
};
