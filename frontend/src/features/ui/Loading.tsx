import Backdrop from "@mui/material/Backdrop";
import CircularProgress from "@mui/material/CircularProgress";
import { useAppSelector } from "../../app/hooks";
import { selectLoading } from "./uiSlice";

/**
 * A full-screen overlay with a spinner, above every other element.
 */
export const Loading = () => {
	const loading = useAppSelector(selectLoading);
	return (
		<Backdrop
			open={loading}
			sx={(theme) => ({
				color: "#fff",
				zIndex: theme.zIndex.tooltip + 1,
			})}
		>
			<CircularProgress
				aria-label="Loading"
				color="inherit"
				size={120}
				variant="indeterminate"
			/>
		</Backdrop>
	);
};
