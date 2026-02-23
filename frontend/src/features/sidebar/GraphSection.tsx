import Box from "@mui/material/Box";
import Slider from "@mui/material/Slider";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useSearchParams } from "react-router";
import {
	LIMITS,
	type LimitName,
	parseLimits,
	setLimit,
} from "../graph/filters";
import { SidebarSection } from "./SidebarSection";

const SLIDERS: { name: LimitName; title: string }[] = [
	{ name: "total_limit", title: "Total vertices" },
	{ name: "center_limit", title: "Center neighbors per page" },
	{ name: "neighbor_limit", title: "Neighbors per vertex" },
];

/**
 * A slider for one limit. It moves freely while it is dragged, and the URL
 * only gets the value when it is released, since each change refetches the
 * graph. Remounted when the URL's value changes, to start over from it.
 */
const LimitSlider = ({
	name,
	title,
	value,
}: {
	name: LimitName;
	title: string;
	value: number;
}) => {
	const [searchParams, setSearchParams] = useSearchParams();
	const [shown, setShown] = useState(value);
	const { max, min } = LIMITS[name];
	return (
		<Box sx={{ width: "100%" }}>
			<Typography id={`${name}-label`} variant="body2">
				{title}
			</Typography>
			<Slider
				aria-labelledby={`${name}-label`}
				max={max}
				min={min}
				onChange={(_, next) => setShown(next)}
				onChangeCommitted={(_, chosen) => {
					const next = setLimit(searchParams, name, chosen);
					// A value the others clamp away, such as more neighbors than
					// the center has, goes back to where it was
					if (parseLimits(next)[name] === value) {
						setShown(value);
					} else {
						setSearchParams(next);
					}
				}}
				size="small"
				step={1}
				value={shown}
				valueLabelDisplay="auto"
			/>
		</Box>
	);
};

/**
 * Sliders for how much of the graph to load: the limits, which are kept in the
 * URL, like the filters, when they are not the API's defaults. Lowering one
 * lowers the others that are more than it.
 */
export const GraphSection = () => {
	const [searchParams] = useSearchParams();
	const limits = parseLimits(searchParams);
	const active = SLIDERS.some(
		({ name }) => limits[name] !== LIMITS[name].default,
	);
	return (
		<SidebarSection
			active={active}
			startOpen={active}
			title="Graph"
			tour="graph-limits"
		>
			{SLIDERS.map(({ name, title }) => (
				<LimitSlider
					key={`${name}:${limits[name]}`}
					name={name}
					title={title}
					value={limits[name]}
				/>
			))}
		</SidebarSection>
	);
};
