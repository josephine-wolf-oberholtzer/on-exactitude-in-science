import type { CSSObject } from "@mui/material/styles";

/**
 * A translucent background that blurs whatever is behind it.
 *
 * ``backdropFilter`` is unprefixed in every current browser, but Safari before
 * 18 only understands ``-webkit-backdrop-filter``. The blur only shows through a
 * translucent background, and Paper's dark-mode elevation overlay is an opaque
 * image, so that goes too.
 */
export const frostedGlass: CSSObject = {
	WebkitBackdropFilter: "blur(5px)",
	backdropFilter: "blur(5px)",
	backgroundColor: "#00000080",
	backgroundImage: "none",
};

/**
 * ``frostedGlass`` with a wider blur and a more opaque black, for what has text
 * to be read over a busy or light background.
 */
export const darkGlass: CSSObject = {
	...frostedGlass,
	WebkitBackdropFilter: "blur(16px)",
	backdropFilter: "blur(16px)",
	backgroundColor: "#000000b0",
};

/**
 * A dark shadow, for what floats over the graph to cast over it. It spreads the
 * same all round, so it serves wherever the thing is, at an edge or a corner.
 */
export const dropShadow: CSSObject = {
	boxShadow: "0 0 32px 2px rgba(0, 0, 0, 0.9)",
};
