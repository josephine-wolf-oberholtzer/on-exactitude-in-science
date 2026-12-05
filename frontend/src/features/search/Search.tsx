import ShuffleRoundedIcon from "@mui/icons-material/ShuffleRounded";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import MenuItem from "@mui/material/MenuItem";
import { styled } from "@mui/material/styles";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
	type SearchResponse,
	useSearchQuery,
	type VertexLabelName,
} from "../../api/api";

type SearchResult = SearchResponse["results"][number];

// The backend returns nothing for fewer characters than this
const MINIMUM_NAME_LENGTH = 3;
const DEBOUNCE_MILLISECONDS = 200;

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
}));

const useDebouncedValue = <T,>(value: T, delay: number): T => {
	const [debounced, setDebounced] = useState(value);
	useEffect(() => {
		const timeout = setTimeout(() => setDebounced(value), delay);
		return () => clearTimeout(timeout);
	}, [value, delay]);
	return debounced;
};

export const Search = () => {
	const navigate = useNavigate();
	const [inputValue, setInputValue] = useState("");
	const [label, setLabel] = useState<"Any" | (typeof LABEL_OPTIONS)[number]>(
		"Any",
	);
	const name = useDebouncedValue(inputValue.trim(), DEBOUNCE_MILLISECONDS);
	const skip = name.length < MINIMUM_NAME_LENGTH;
	const { data, isFetching } = useSearchQuery(
		{
			label:
				label === "Any" ? undefined : (label.toLowerCase() as VertexLabelName),
			name,
		},
		{ skip },
	);
	const options = skip ? [] : (data?.results ?? []);
	return (
		<ExSearch>
			<Button startIcon={<ShuffleRoundedIcon />}>Random</Button>
			<Autocomplete<SearchResult>
				blurOnSelect
				sx={{ flexGrow: 1, minWidth: 200 }}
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
				loading={isFetching}
				noOptionsText='Start searching... e.g. "bjork"'
				onChange={(_event, result) => {
					if (result === null) return;
					setInputValue("");
					navigate(
						result.label === "track"
							? `/release/${result.id}/track/${result.index}`
							: `/${result.label}/${result.id}`,
					);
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
										{isFetching && (
											<CircularProgress color="inherit" size={20} />
										)}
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
							{(option.label === "release" || option.label === "track") && (
								<Typography color="text.secondary" noWrap variant="body2">
									({option.year ?? "unknown"}){" "}
									{option.label === "track" && option.release_name}
								</Typography>
							)}
						</div>
						<Typography
							color="text.secondary"
							style={{ flexShrink: 0 }}
							variant="body2"
						>
							{option.label}
						</Typography>
					</li>
				)}
				value={null}
				style={{ width: 400 }}
			/>
			<TextField
				label="Type"
				onChange={(event) => setLabel(event.target.value as typeof label)}
				select
				size="small"
				style={{ width: 120 }}
				value={label}
				variant="outlined"
			>
				{LABEL_OPTIONS.map((option) => (
					<MenuItem key={option} value={option}>
						{option}
					</MenuItem>
				))}
			</TextField>
		</ExSearch>
	);
};
