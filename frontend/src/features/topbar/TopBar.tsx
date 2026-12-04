import MenuRoundedIcon from "@mui/icons-material/Menu";
import MenuOpenRoundedIcon from "@mui/icons-material/MenuOpen";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import { styled } from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { Search } from "../search/Search";
import { toggleSidebar } from "../ui/uiSlice";

const ExAppBar = styled(AppBar)(({ theme }) => ({
	backdropFilter: "blur(5px)",
	backgroundColor: "#00000080",
	borderBottomColor: "#ffffff20",
	borderBottomStyle: "solid",
	borderBottomWidth: "1px",
	display: "flex",
	zIndex: theme.zIndex.drawer + 1,
}));

const ExIconButton = styled(IconButton)(({ theme }) => ({
	marginRight: theme.spacing(2),
}));

const ExTitle = styled(Typography)({
	flexGrow: 1,
});

export const TopBar = () => {
	const dispatch = useAppDispatch();
	const sidebarOpen = useAppSelector((state) => state.ui.sidebarOpen);
	return (
		<ExAppBar position="fixed">
			<Toolbar>
				<ExIconButton
					aria-label="menu"
					color="primary"
					edge="start"
					onClick={() => dispatch(toggleSidebar())}
				>
					{sidebarOpen ? <MenuOpenRoundedIcon /> : <MenuRoundedIcon />}
				</ExIconButton>
				<ExTitle color="primary" variant="h6">
					On Exactitude In Science
				</ExTitle>
				<Search />
			</Toolbar>
		</ExAppBar>
	);
};
