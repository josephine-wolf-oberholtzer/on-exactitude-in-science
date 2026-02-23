import ShuffleRoundedIcon from "@mui/icons-material/ShuffleRounded";
import Autocomplete from "@mui/material/Autocomplete";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import { styled } from "@mui/material/styles";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
	type SearchResponse,
	useSearchQuery,
	type VertexLabelName,
} from "../../api/api";
import { entityPath } from "../graph/entityPath";
import { filtersSearch } from "../graph/filters";

type SearchResult = SearchResponse["results"][number];

// The backend returns nothing for fewer characters than this
const MINIMUM_NAME_LENGTH = 3;
const DEBOUNCE_MILLISECONDS = 500;

const LABEL_OPTIONS = [
	"Any",
	"Artist",
	"Company",
	"Master",
	"Release",
	"Track",
] as const;

const ExSearch = styled("div")(({ theme }) => ({
	alignItems: "center",
	display: "flex",
	gap: theme.spacing(1),
	// Lets it, and the field in it, give way to a narrow screen, rather than
	// wrapping or pushing the top bar wider
	minWidth: 0,
}));

/**
 * A value that follows ``value`` after it has stopped changing for ``delay``
 * milliseconds. A value that ``immediate`` is true of is followed at once.
 */
const useDebouncedValue = <T,>(
	value: T,
	delay: number,
	immediate?: (value: T) => boolean,
): T => {
	const [debounced, setDebounced] = useState(value);
	useEffect(() => {
		if (immediate?.(value)) {
			setDebounced(value);
			return;
		}
		const timeout = setTimeout(() => setDebounced(value), delay);
		return () => clearTimeout(timeout);
	}, [value, delay, immediate]);
	return debounced;
};

/** The year, a track's release, and its place on it, as the caption has them: "1993 · Debut · A2" */
const details = (option: SearchResult): string =>
	[option.year, option.title, option.position]
		.filter(
			(detail) => detail !== null && detail !== undefined && detail !== "",
		)
		.join(" · ");

const tooShort = (name: string) => name.length < MINIMUM_NAME_LENGTH;

export const Search = () => {
	const navigate = useNavigate();
	// Filters carry over to whatever entity we go to
	const [searchParams] = useSearchParams();
	const search = filtersSearch(searchParams);
	const [inputValue, setInputValue] = useState("");
	const [label, setLabel] = useState<"Any" | (typeof LABEL_OPTIONS)[number]>(
		"Any",
	);
	const typed = inputValue.trim();
	// Emptying the box, as leaving it or choosing a result does, starts over at
	// once, and does not wait for the debounce
	const name = useDebouncedValue(typed, DEBOUNCE_MILLISECONDS, tooShort);
	const skip = tooShort(typed) || tooShort(name);
	const { currentData, isFetching } = useSearchQuery(
		{
			label:
				label === "Any" ? undefined : (label.toLowerCase() as VertexLabelName),
			name,
		},
		{ skip },
	);
	// While a search is refined, the results of the last one stay until the new
	// ones arrive. ``currentData`` goes when the arguments change, and ``data``
	// goes only when the query does, which is not when the box is emptied.
	const [held, setHeld] = useState<SearchResult[]>([]);
	if (tooShort(typed)) {
		if (held.length > 0) {
			setHeld([]);
		}
	} else if (currentData && currentData.results !== held) {
		setHeld(currentData.results);
	}
	const options = tooShort(typed) ? [] : (currentData?.results ?? held);
	// Typed, but not yet searched for, as the debounce is still running
	const loading = isFetching || (!tooShort(typed) && typed !== name);
	return (
		<ExSearch>
			<Autocomplete<SearchResult>
				blurOnSelect
				data-tour="search"
				sx={{ flexShrink: 1, minWidth: 0, width: 400 }}
				clearOnBlur
				clearOnEscape
				clearText=""
				selectOnFocus
				filterOptions={(x) => x}
				filterSelectedOptions
				getOptionKey={(option) =>
					`${option.label}-${option.id}-${option.index}`
				}
				getOptionLabel={(option) => option.name}
				isOptionEqualToValue={(option, value) =>
					option.id === value.id &&
					option.index === value.index &&
					option.label === value.label
				}
				loading={loading}
				noOptionsText='Start searching... e.g. "bjork"'
				onChange={(_event, result) => {
					if (result === null) return;
					setInputValue("");
					navigate(`${entityPath(result)}${search}`);
				}}
				onInputChange={(_event, newInputValue) => setInputValue(newInputValue)}
				inputValue={inputValue}
				options={options}
				renderInput={(params) => (
					<TextField
						{...params}
						fullWidth
						label="Search"
						size="small"
						slotProps={{
							...params.slotProps,
							input: {
								...params.slotProps.input,
								endAdornment: (
									<>
										{loading && <CircularProgress color="inherit" size={20} />}
										{params.slotProps.input.endAdornment}
									</>
								),
							},
						}}
						variant="outlined"
					/>
				)}
				renderOption={({ key, ...props }, option) => (
					<li
						key={key}
						{...props}
						style={{ alignItems: "flex-start", gap: 16 }}
					>
						{/* minWidth: 0 lets this flex child shrink so noWrap can ellipsize */}
						<div style={{ flexGrow: 1, minWidth: 0 }}>
							<Typography noWrap>{option.name}</Typography>
							{option.artists && (
								<Typography
									color="textSecondary"
									noWrap
									// Overline lines are tall: this one is drawn up under the line
									// above, and has no more below it than the name's line does
									sx={{ display: "block", mb: -0.75, mt: -0.5 }}
									variant="overline"
								>
									{option.artists}
								</Typography>
							)}
							{details(option) && (
								<Typography
									color="textSecondary"
									noWrap
									// Overline lines are tall: this one is drawn up under the line
									// above, and has no more below it than the name's line does.
									// Under the artists it is drawn up further, as capitals have
									// no descenders and so look further apart than the name and
									// the artists do.
									sx={{
										display: "block",
										mb: -0.75,
										mt: option.artists ? -1.25 : -0.5,
									}}
									variant="overline"
								>
									{details(option)}
								</Typography>
							)}
						</div>
						<Typography
							color="textSecondary"
							// Overline lines are taller than the name's, so this one is set to its height
							style={{ flexShrink: 0, lineHeight: "1.5rem" }}
							variant="overline"
						>
							{option.label}
						</Typography>
					</li>
				)}
				value={null}
			/>
			<TextField
				label="Type"
				onChange={(event) => setLabel(event.target.value as typeof label)}
				select
				size="small"
				sx={{ flexShrink: 0, width: { xs: 96, sm: 120 } }}
				value={label}
				variant="outlined"
			>
				{LABEL_OPTIONS.map((option) => (
					<MenuItem key={option} value={option}>
						{option}
					</MenuItem>
				))}
			</TextField>
			<IconButton
				aria-label="Random"
				data-tour="random"
				color="primary"
				onClick={() =>
					navigate(
						`${label === "Any" ? "/random" : `/random/${label.toLowerCase()}`}${search}`,
					)
				}
				sx={{ flexShrink: 0 }}
			>
				<ShuffleRoundedIcon />
			</IconButton>
		</ExSearch>
	);
};
