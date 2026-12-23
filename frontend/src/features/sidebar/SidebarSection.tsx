import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";
import MoreIcon from "@mui/icons-material/More";
import Box from "@mui/material/Box";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { useAppSelector } from "../../app/hooks";
import { selectTourSection } from "../tour/tourSlice";

/**
 * A wrapping row of chips, or of whatever the section holds.
 */
const Chips = ({
	children,
	flush = false,
}: {
	children: ReactNode;
	// Without space above and below
	flush?: boolean;
}) => (
	<>
		<Divider />
		<Box
			sx={{
				display: "flex",
				flexWrap: "wrap",
				justifyContent: "left",
				mx: 1,
				my: flush ? 0 : 1,
				"& > *": { m: 1 },
			}}
		>
			{children}
		</Box>
	</>
);

/**
 * A collapsible sidebar section. Its contents come in four lists, each of
 * which, if it has anything, gets a divider above it:
 *
 * 1. the ``selected`` chips,
 * 2. the ``unselected`` chips,
 * 3. the ``suggested`` chips, which are worth a look but aren't in the graph,
 * 4. any other ``children``, such as form fields.
 *
 * ``controls`` go first, above a divider, and unlike ``children`` do not stop
 * the section from being empty: they only say how to read the rest.
 *
 * The title is struck through if there is nothing at all, and marked with an
 * icon if the section has an active selection.
 */
export const SidebarSection = ({
	active = false,
	children,
	controls,
	selected = [],
	startOpen,
	suggested = [],
	title,
	tour,
	unselected = [],
}: {
	active?: boolean;
	children?: ReactNode;
	controls?: ReactNode;
	selected?: ReactNode[];
	startOpen: boolean;
	suggested?: ReactNode[];
	title: string;
	// What the tour calls the section's header, as its ``data-tour``
	tour?: string;
	unselected?: ReactNode[];
}) => {
	const [open, setOpen] = useState(startOpen);
	// The tour opens a section, and puts it back as it was
	const heldByTour = useAppSelector(selectTourSection) === tour && !!tour;
	// biome-ignore lint/correctness/useExhaustiveDependencies: only as the hold starts and ends
	useEffect(() => {
		if (!heldByTour) return;
		const before = open;
		setOpen(true);
		return () => setOpen(before);
	}, [heldByTour]);
	const empty =
		!selected.length && !unselected.length && !suggested.length && !children;
	return (
		<Fragment>
			<ListItemButton
				aria-expanded={open}
				data-tour={tour}
				onClick={() => setOpen(!open)}
			>
				{active && (
					<ListItemIcon>
						<MoreIcon />
					</ListItemIcon>
				)}
				<ListItemText
					primary={title}
					slotProps={{
						primary: {
							sx: { textDecoration: empty ? "line-through" : "none" },
						},
					}}
				/>
				{open ? <ExpandLess /> : <ExpandMore />}
			</ListItemButton>
			<Collapse in={open} unmountOnExit>
				{controls && <Chips flush>{controls}</Chips>}
				{selected.length > 0 && <Chips>{selected}</Chips>}
				{unselected.length > 0 && <Chips>{unselected}</Chips>}
				{suggested.length > 0 && <Chips>{suggested}</Chips>}
				{children && <Chips>{children}</Chips>}
			</Collapse>
			<Divider />
		</Fragment>
	);
};
