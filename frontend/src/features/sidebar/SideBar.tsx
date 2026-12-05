import Drawer from "@mui/material/Drawer";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { toggleSidebar } from "../ui/uiSlice";

export const SideBar = () => {
	const dispatch = useAppDispatch();
	const sidebarOpen = useAppSelector((state) => state.ui.sidebarOpen);
	return (
		<Drawer
			onClose={() => dispatch(toggleSidebar())}
			open={sidebarOpen}
			slotProps={{ paper: { sx: { ...frostedGlass, p: 2, width: 280 } } }}
			variant="persistent"
		>
			<Toolbar />
			<Typography variant="h6">Filters</Typography>
		</Drawer>
	);
};
