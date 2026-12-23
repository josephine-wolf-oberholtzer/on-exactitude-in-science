import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { closeSnackbar, selectSnackbar } from "./uiSlice";

export const ErrorSnackbar = () => {
	const dispatch = useAppDispatch();
	const { message, open } = useAppSelector(selectSnackbar);
	const close = () => dispatch(closeSnackbar());
	return (
		<Snackbar
			autoHideDuration={6000}
			onClose={(_, reason) => reason !== "clickaway" && close()}
			open={open}
		>
			<Alert onClose={close} severity="error" variant="filled">
				{message}
			</Alert>
		</Snackbar>
	);
};
