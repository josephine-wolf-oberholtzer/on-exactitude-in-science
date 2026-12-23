import HelpOutlinedIcon from "@mui/icons-material/HelpOutlined";
import IconButton from "@mui/material/IconButton";
import { useAppDispatch } from "../../app/hooks";
import { start } from "./tourSlice";

/**
 * A question mark, which starts the tour, on whatever graph is on the page.
 */
export const TourButton = () => {
	const dispatch = useAppDispatch();
	return (
		<IconButton
			aria-label="Tutorial"
			color="primary"
			onClick={() => dispatch(start())}
			sx={{ flexShrink: 0 }}
		>
			<HelpOutlinedIcon />
		</IconButton>
	);
};
