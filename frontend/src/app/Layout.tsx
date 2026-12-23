import Container from "@mui/material/Container";
import { Outlet } from "react-router";
import { SideBar } from "../features/sidebar/SideBar";
import { TopBar } from "../features/topbar/TopBar";
import { Tour } from "../features/tour/Tour";
import { ErrorSnackbar } from "../features/ui/ErrorSnackbar";
import { Loading } from "../features/ui/Loading";

export const Layout = () => {
	return (
		<>
			<TopBar />
			<SideBar />
			<Container component="main" sx={{ py: 3 }}>
				<Outlet />
			</Container>
			<Tour />
			<ErrorSnackbar />
			<Loading />
		</>
	);
};
