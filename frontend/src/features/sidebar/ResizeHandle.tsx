import Box from "@mui/material/Box";
import type { KeyboardEvent, PointerEvent } from "react";

const KEYBOARD_STEP = 16;

/**
 * A draggable strip on the right edge of a left-anchored panel, for changing
 * the panel's width. Drag it with a pointer, or focus it and use the arrow
 * keys. The width is clamped to ``[min, max]``.
 */
export const ResizeHandle = ({
	max,
	min,
	onChange,
	width,
}: {
	max: number;
	min: number;
	onChange: (width: number) => void;
	width: number;
}) => {
	const change = (value: number) =>
		onChange(Math.min(max, Math.max(min, Math.round(value))));
	const onPointerDown = (event: PointerEvent<HTMLElement>) => {
		// Keep getting moves when the pointer leaves the strip, and don't let the
		// drag start selecting text
		event.currentTarget.setPointerCapture(event.pointerId);
		event.preventDefault();
	};
	const onPointerMove = (event: PointerEvent<HTMLElement>) => {
		// The panel starts at the left edge of the window
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			change(event.clientX);
		}
	};
	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		const step = { ArrowLeft: -KEYBOARD_STEP, ArrowRight: KEYBOARD_STEP }[
			event.key
		];
		if (step !== undefined) {
			event.preventDefault();
			change(width + step);
		}
	};
	return (
		<Box
			aria-label="Resize sidebar"
			aria-orientation="vertical"
			aria-valuemax={max}
			aria-valuemin={min}
			aria-valuenow={width}
			onKeyDown={onKeyDown}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			role="separator"
			sx={{
				bottom: 0,
				cursor: "col-resize",
				position: "absolute",
				right: 0,
				top: 0,
				touchAction: "none",
				userSelect: "none",
				width: 6,
				zIndex: 1,
				"&:hover, &:focus-visible, &:active": {
					backgroundColor: "action.selected",
					outline: "none",
				},
			}}
			tabIndex={0}
		/>
	);
};
