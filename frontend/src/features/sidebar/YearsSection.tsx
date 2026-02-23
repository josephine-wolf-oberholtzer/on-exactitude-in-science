import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useAppSelector } from "../../app/hooks";
import { parseYears, setYears, splitYears } from "../graph/filters";
import { selectGraphYearBounds } from "../graph/graphSlice";
import { SidebarSection } from "./SidebarSection";

const parseYear = (text: string): number | undefined => {
	const year = Number(text);
	return text.trim() !== "" && Number.isInteger(year) && year >= 0
		? year
		: undefined;
};

/**
 * The two ends of the range. Edits are applied to the URL on Enter, or when
 * focus leaves both fields, not on every keystroke, since each change
 * refetches the graph. Remounted when the URL's range changes, to start over
 * from it.
 */
const YearsFields = ({ years }: { years: string | undefined }) => {
	const [searchParams, setSearchParams] = useSearchParams();
	const bounds = useAppSelector(selectGraphYearBounds);
	const [initialStart, initialEnd] = splitYears(years);
	const [start, setStart] = useState(initialStart);
	const [end, setEnd] = useState(initialEnd);
	const apply = () => {
		const next = setYears(searchParams, parseYear(start), parseYear(end));
		if (parseYears(next) !== years) setSearchParams(next);
	};
	return (
		<Box
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) apply();
			}}
			onKeyDown={(event) => {
				if (event.key === "Enter") apply();
			}}
			sx={{ alignItems: "center", display: "flex", gap: 1.5 }}
		>
			<TextField
				label="From"
				onChange={(event) => setStart(event.target.value)}
				placeholder={bounds?.[0].toString()}
				size="small"
				slotProps={{ htmlInput: { min: 0, step: 1 } }}
				type="number"
				value={start}
			/>
			<TextField
				label="To"
				onChange={(event) => setEnd(event.target.value)}
				placeholder={bounds?.[1].toString()}
				size="small"
				slotProps={{ htmlInput: { min: 0, step: 1 } }}
				type="number"
				value={end}
			/>
			{years && (
				<Chip
					aria-label="Clear years"
					label="Clear"
					onClick={() => setSearchParams(setYears(searchParams))}
					variant="outlined"
				/>
			)}
		</Box>
	);
};

/**
 * An inclusive range of years, kept in the URL as ``years=START:END``. The
 * placeholders show the range of the years in the loaded graph.
 */
export const YearsSection = () => {
	const [searchParams] = useSearchParams();
	const years = parseYears(searchParams);
	return (
		<SidebarSection
			active={years !== undefined}
			startOpen={years !== undefined}
			title="Years"
			tour="years"
		>
			<YearsFields key={years ?? ""} years={years} />
		</SidebarSection>
	);
};
