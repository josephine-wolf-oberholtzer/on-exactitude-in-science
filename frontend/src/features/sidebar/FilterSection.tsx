import CancelIcon from "@mui/icons-material/Cancel";
import FilterListIcon from "@mui/icons-material/FilterList";
import StarRateRoundedIcon from "@mui/icons-material/StarRateRounded";
import Badge from "@mui/material/Badge";
import Chip from "@mui/material/Chip";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import {
	clearFilter,
	type FilterCategory,
	parseFilters,
	toggleFilter,
} from "../graph/filters";
import {
	selectCenterValues,
	selectGraphValueCounts,
} from "../graph/graphSlice";
import { setHighlightPreview } from "../graph/highlightSlice";
import { SidebarSection } from "./SidebarSection";

/**
 * A sidebar section with a chip for each value of a category, selected ones
 * and unselected ones in separate lists. A badge counts the loaded vertices
 * (or, for roles, edges) with the value, and a star marks the values that the
 * center vertex has. Clicking a chip toggles its filter in the URL. While the
 * pointer is over a chip, what has its value is lit up in the graph, which is
 * kept in the store alone.
 *
 * Any ``children`` go in the section above the chips, such as a switch, and do
 * not count as something in it.
 *
 * ``alwaysShow`` lists values that get a chip even when the graph has none of
 * them, and ``display`` turns a value into the text on its chip. With
 * ``suggestCenterValues``, the center's values that are missing from the graph
 * (because other filters left them out) are suggested, with a "?" badge.
 */
export const FilterSection = ({
	alwaysShow = [],
	category,
	children,
	display = (value) => value,
	suggestCenterValues = false,
	title,
}: {
	alwaysShow?: readonly string[];
	category: FilterCategory;
	children?: ReactNode;
	display?: (value: string) => string;
	suggestCenterValues?: boolean;
	title: string;
}) => {
	const [searchParams, setSearchParams] = useSearchParams();
	const counts = useAppSelector(selectGraphValueCounts)[category];
	const centerValues = useAppSelector(selectCenterValues)[category];
	const dispatch = useAppDispatch();
	const selected = parseFilters(searchParams)[category];
	const toggle = (value: string) =>
		setSearchParams(toggleFilter(searchParams, category, value));
	const preview = (value: string) =>
		dispatch(setHighlightPreview({ category, value }));
	const byName = (a: string, b: string) => display(a).localeCompare(display(b));

	const chip = (value: string, isSelected: boolean, badge: number | "?") => (
		<Badge badgeContent={badge} key={value} showZero>
			<Chip
				aria-pressed={isSelected}
				color={isSelected ? "primary" : "default"}
				deleteIcon={isSelected ? <CancelIcon /> : <FilterListIcon />}
				icon={
					centerValues.includes(value) ? <StarRateRoundedIcon /> : undefined
				}
				label={display(value)}
				onClick={() => toggle(value)}
				onDelete={() => toggle(value)}
				onBlur={() => dispatch(setHighlightPreview(null))}
				onFocus={() => preview(value)}
				onMouseEnter={() => preview(value)}
				onMouseLeave={() => dispatch(setHighlightPreview(null))}
				variant={isSelected ? "filled" : "outlined"}
			/>
		</Badge>
	);

	// A selected value may no longer be in the graph that it filtered down
	const suggestedValues = suggestCenterValues
		? centerValues.filter(
				(value) => !counts[value] && !selected.includes(value),
			)
		: [];
	const unselectedValues = [...new Set([...Object.keys(counts), ...alwaysShow])]
		.filter((value) => !selected.includes(value))
		.sort(byName);

	const selectedChips = selected.length
		? [
				...[...selected]
					.sort(byName)
					.map((value) => chip(value, true, counts[value] ?? 0)),
				// Inside an invisible badge, like the other chips, so that it sits
				// in the same kind of box and lines up with them
				<Badge invisible key="clear">
					<Chip
						aria-label={`Clear ${title.toLowerCase()}`}
						label="Clear Filters"
						onClick={() => setSearchParams(clearFilter(searchParams, category))}
						variant="outlined"
					/>
				</Badge>,
			]
		: [];

	return (
		<SidebarSection
			active={selected.length > 0}
			controls={children}
			selected={selectedChips}
			// Start open if the URL already selects something
			startOpen={selected.length > 0}
			suggested={[...suggestedValues]
				.sort(byName)
				.map((v) => chip(v, false, "?"))}
			title={title}
			tour={`filter-${category}`}
			unselected={unselectedValues.map((value) =>
				chip(value, false, counts[value] ?? 0),
			)}
		/>
	);
};
