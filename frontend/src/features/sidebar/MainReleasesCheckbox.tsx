import Checkbox from "@mui/material/Checkbox";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import { useSearchParams } from "react-router";
import { parseMainReleasesOnly, setMainReleasesOnly } from "../graph/filters";

/**
 * Whether to leave out releases and tracks that are not main releases, such as
 * reissues. Checked by default, and kept in the URL, like the filters, when
 * not.
 */
export const MainReleasesCheckbox = () => {
	const [searchParams, setSearchParams] = useSearchParams();
	return (
		<>
			<FormControlLabel
				control={
					<Checkbox
						checked={parseMainReleasesOnly(searchParams)}
						onChange={(event) =>
							setSearchParams(
								setMainReleasesOnly(searchParams, event.target.checked),
							)
						}
					/>
				}
				data-tour="main-releases"
				label="Main releases only"
				// Over the label's own margin, so that the box lines up with the
				// sections' text and chips
				sx={{ ml: "-9px", pl: 2, py: 0.5, width: "100%", mr: 0 }}
			/>
			<Divider />
		</>
	);
};
