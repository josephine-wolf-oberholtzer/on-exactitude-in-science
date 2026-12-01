import Drawer from "@mui/material/Drawer";
import Typography from "@mui/material/Typography";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { toggleSidebar } from "../ui/uiSlice";

export const SideBar = () => {
	const dispatch = useAppDispatch();
	const sidebarOpen = useAppSelector((state) => state.ui.sidebarOpen);
	return (
        <Drawer
            onClose={() => dispatch(toggleSidebar())}
            open={sidebarOpen}
            slotProps={{ paper: { sx: { p: 2, width: 280 } } }}
            variant="persistent"
        >
            <Typography variant="h6">Filters</Typography>
        </Drawer>
    );
};
