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
