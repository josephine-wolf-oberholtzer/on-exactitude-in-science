import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { useSearchParams } from "react-router";
import { type OpCategory, parseOps, setOp } from "../graph/filters";

/**
 * Whether a vertex must have all of the selected values of a category, rather
 * than any of them: OR on the left, AND on the right, and the one in force is
 * the stronger. Kept in the URL, like the filters, and OR by default.
 *
 * It sits in a row of the section's like a chip does, so its left edge, the
 * label's, lines up with theirs.
 */
export const OpSwitch = ({ category }: { category: OpCategory }) => {
	const [searchParams, setSearchParams] = useSearchParams();
	const all = parseOps(searchParams)[category] === "and";
	const label = (text: string, active: boolean) => (
		<Typography
			aria-hidden
			color={active ? "textPrimary" : "textSecondary"}
			variant="body2"
		>
			{text}
		</Typography>
	);
	return (
		<Stack
			direction="row"
			spacing={0.5}
			sx={{
				alignItems: "center",
				// Over the section's margin on what it holds
				"&&": { my: 0 },
			}}
		>
			{label("OR", !all)}
			<Switch
				checked={all}
				onChange={(event) =>
					setSearchParams(
						setOp(searchParams, category, event.target.checked ? "and" : "or"),
					)
				}
				slotProps={{ input: { "aria-label": "Match all" } }}
			/>
			{label("AND", all)}
		</Stack>
	);
};
