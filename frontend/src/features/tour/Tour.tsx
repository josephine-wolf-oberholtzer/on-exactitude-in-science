import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Popper, { type PopperProps } from "@mui/material/Popper";
import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useRef, useState } from "react";
import { darkGlass, dropShadow } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { selectGraphCenter } from "../graph/graphSlice";
import { vertexBox } from "../graph/graphViewport";
import { setSidebarOpen } from "../ui/uiSlice";
import { STEPS, type TourTarget } from "./steps";
import { back, end, next, selectTour } from "./tourSlice";

interface Rect {
	height: number;
	left: number;
	// A circle, not a rectangle, as a vertex of the graph is
	round?: boolean;
	top: number;
	width: number;
}

/** What the popper gives, to be told to move when the box does */
type PopperInstance = NonNullable<
	Extract<PopperProps["popperRef"], { current: unknown }>["current"]
>;

/** Pixels of room around what is pointed at */
const PADDING = 6;
// Over the top bar, which is over the sidebar, and over the dialogs
const Z_OVERLAY = 1400;

/**
 * Where a target is, in the page's pixels, and the element if it is one, or
 * ``null`` if it is not on the page.
 */
const locate = (
	target: Exclude<TourTarget, { center: true }>,
): { box: Rect; element?: Element } | null => {
	if ("vertex" in target) {
		const box = vertexBox(target.vertex);
		return box ? { box: { ...box, round: true } } : null;
	}
	const element = document.querySelector(`[data-tour="${target.selector}"]`);
	if (!element?.isConnected) return null;
	const { height, left, top, width } = element.getBoundingClientRect();
	return { box: { height, left, top, width }, element };
};

const sameBox = (a: Rect | null, b: Rect | null): boolean =>
	a === b ||
	(a !== null &&
		b !== null &&
		a.left === b.left &&
		a.round === b.round &&
		a.top === b.top &&
		a.width === b.width &&
		a.height === b.height);

/**
 * Follow a step's target for as long as the tour is on it, every frame, since
 * a vertex moves as the graph settles and the sidebar slides as it opens.
 * ``null`` if there is none, or it is not there yet, or at all.
 */
const useTargetBox = (
	target: Exclude<TourTarget, { center: true }> | undefined,
	stepKey: number,
): Rect | null => {
	const [box, setBox] = useState<Rect | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: restarts for each step
	useEffect(() => {
		setBox(null);
		if (!target) return;
		let scrolled = false;
		let frame = 0;
		const tick = () => {
			const found = locate(target);
			if (found) {
				if (!scrolled) {
					found.element?.scrollIntoView?.({ block: "nearest" });
					scrolled = true;
				}
				setBox((previous) =>
					sameBox(previous, found.box) ? previous : found.box,
				);
			} else {
				setBox(null);
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [target, stepKey]);
	return box;
};

/**
 * A guided tour of the page: one thing at a time is lit up, with a card that
 * says what it is. The rest of the page is dimmed and out of reach until the
 * tour is over.
 *
 * Which steps there are is in ``steps.ts``, and where the tour is is in the
 * store, so that anything can start it.
 */
export const Tour = () => {
	const dispatch = useAppDispatch();
	const { active, step: index } = useAppSelector(selectTour);
	const sidebarOpen = useAppSelector((state) => state.ui.sidebarOpen);
	const step = STEPS[index];
	const card = useRef<HTMLDivElement>(null);
	// The center is whatever the graph's is, so there is none until it has loaded
	const centerId = useAppSelector(selectGraphCenter)?.id;
	const target = useMemo(
		() =>
			step.target && "center" in step.target
				? centerId
					? { vertex: centerId }
					: undefined
				: step.target,
		[step, centerId],
	);
	const box = useTargetBox(active ? target : undefined, index);
	const boxRef = useRef<Rect | null>(null);
	boxRef.current = box;
	const popper = useRef<PopperInstance | null>(null);

	// The page as it was, which the tour puts back
	const sidebarBefore = useRef(sidebarOpen);
	const wasActive = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when the tour starts or ends
	useEffect(() => {
		if (active && !wasActive.current) sidebarBefore.current = sidebarOpen;
		if (!active && wasActive.current) {
			dispatch(setSidebarOpen(sidebarBefore.current));
		}
		wasActive.current = active;
	}, [active]);

	// Get the page ready for the step
	// biome-ignore lint/correctness/useExhaustiveDependencies: for each step
	useEffect(() => {
		if (!active) return;
		if (step.sidebar !== undefined) dispatch(setSidebarOpen(step.sidebar));
		step.before?.(dispatch);
	}, [active, index]);

	// Keep the card at the box as it moves
	// biome-ignore lint/correctness/useExhaustiveDependencies: for each move of the box
	useEffect(() => {
		popper.current?.update();
	}, [box]);

	// Focus goes to the card for each step, and stays in it
	// biome-ignore lint/correctness/useExhaustiveDependencies: for each step
	useEffect(() => {
		if (!active) return;
		card.current?.querySelector<HTMLElement>("[data-primary]")?.focus();
	}, [active, index]);
	useEffect(() => {
		if (!active) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				dispatch(end());
			} else if (event.key === "ArrowRight") {
				dispatch(next());
			} else if (event.key === "ArrowLeft") {
				dispatch(back());
			} else if (event.key === "Tab") {
				const buttons = [
					...(card.current?.querySelectorAll<HTMLElement>(
						"button:not(:disabled)",
					) ?? []),
				];
				if (!buttons.length) return;
				const first = buttons[0];
				const last = buttons[buttons.length - 1];
				const focused = document.activeElement;
				if (!card.current?.contains(focused)) {
					event.preventDefault();
					first.focus();
				} else if (event.shiftKey && focused === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && focused === last) {
					event.preventDefault();
					first.focus();
				}
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [active, dispatch]);

	const anchor = useMemo(
		() => ({
			getBoundingClientRect: () => {
				const { height, left, top, width } = boxRef.current ?? {
					height: 0,
					left: 0,
					top: 0,
					width: 0,
				};
				return DOMRect.fromRect({
					height: height + 2 * PADDING,
					width: width + 2 * PADDING,
					x: left - PADDING,
					y: top - PADDING,
				});
			},
		}),
		[],
	);

	if (!active) return null;
	const last = index === STEPS.length - 1;
	const content = (
		<Paper
			aria-describedby="tour-body"
			aria-labelledby="tour-title"
			aria-modal="true"
			ref={card}
			role="dialog"
			sx={{
				...darkGlass,
				...dropShadow,
				border: "1px solid #ffffff20",
				borderRadius: "20px",
				maxWidth: 340,
				p: 2,
				pointerEvents: "auto",
			}}
		>
			<Typography id="tour-title" variant="h6">
				{step.title}
			</Typography>
			<Box id="tour-body" sx={{ mt: 0.5 }}>
				{[step.body].flat().map((paragraph) => (
					<Typography key={paragraph} sx={{ mt: 1 }} variant="body2">
						{paragraph}
					</Typography>
				))}
			</Box>
			<Box sx={{ alignItems: "center", display: "flex", gap: 1, mt: 1.5 }}>
				<Typography
					color="textSecondary"
					sx={{ flexGrow: 1 }}
					variant="caption"
				>
					{index + 1} / {STEPS.length}
				</Typography>
				{!last && (
					<Button onClick={() => dispatch(end())} size="small">
						Skip
					</Button>
				)}
				<Button
					disabled={index === 0}
					onClick={() => dispatch(back())}
					size="small"
				>
					Back
				</Button>
				<Button
					data-primary
					onClick={() => dispatch(next())}
					size="small"
					variant="contained"
				>
					{last ? "Done" : "Next"}
				</Button>
			</Box>
		</Paper>
	);
	return (
		<>
			<Box
				// Over the page, and in the way of it: nothing but the card can be clicked
				sx={{
					backgroundColor: box ? "transparent" : "#ffffff30",
					inset: 0,
					position: "fixed",
					zIndex: Z_OVERLAY,
				}}
			/>
			{box && (
				<Box
					// A hole in the dimming, which is the shadow around it
					sx={{
						borderRadius: box.round ? "50%" : "6px",
						boxShadow: "0 0 0 100vmax #ffffff30",
						height: box.height + 2 * PADDING,
						left: box.left - PADDING,
						outline: "1px solid",
						outlineColor: "primary.main",
						pointerEvents: "none",
						position: "fixed",
						top: box.top - PADDING,
						width: box.width + 2 * PADDING,
						zIndex: Z_OVERLAY,
					}}
				/>
			)}
			{box ? (
				<Popper
					anchorEl={anchor}
					modifiers={[
						{ name: "offset", options: { offset: [0, 12] } },
						{ name: "preventOverflow", options: { padding: 8 } },
					]}
					open
					placement={step.placement ?? "bottom"}
					popperRef={popper}
					sx={{ zIndex: Z_OVERLAY + 1 }}
				>
					{content}
				</Popper>
			) : (
				<Box
					// Nothing to point at: in the middle of the page
					sx={{
						alignItems: "center",
						display: "flex",
						inset: 0,
						justifyContent: "center",
						pointerEvents: "none",
						position: "fixed",
						zIndex: Z_OVERLAY + 1,
					}}
				>
					{content}
				</Box>
			)}
		</>
	);
};
