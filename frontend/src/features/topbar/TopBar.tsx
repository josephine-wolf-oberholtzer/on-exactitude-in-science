import MenuRoundedIcon from "@mui/icons-material/Menu";
import MenuOpenRoundedIcon from "@mui/icons-material/MenuOpen";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import { styled } from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router";
import { dropShadow, frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { Search } from "../search/Search";
import { TourButton } from "../tour/TourButton";
import { toggleSidebar } from "../ui/uiSlice";
import { InfoDialog } from "./InfoDialog";

// ``&&`` raises specificity: AppBar's own background rule would otherwise win
const ExAppBar = styled(AppBar)(({ theme }) => ({
	"&&": {
		...frostedGlass,
		...dropShadow,
		borderBottomColor: "#ffffff20",
		borderBottomStyle: "solid",
		borderBottomWidth: "1px",
		display: "flex",
		zIndex: theme.zIndex.drawer + 1,
	},
}));

const ExIconButton = styled(IconButton)(({ theme }) => ({
	marginRight: theme.spacing(2),
}));

// Always there to take up the room between the menu and the search, and to push
// the search to the right, even when what it holds is hidden
const ExTitle = styled(Typography)({
	flexGrow: 1,
	minWidth: 0,
});

export const TopBar = () => {
	const dispatch = useAppDispatch();
	const sidebarOpen = useAppSelector((state) => state.ui.sidebarOpen);
	return (
		<ExAppBar position="fixed">
			{/* One row, at the toolbar's own height, however narrow the screen */}
			<Toolbar sx={{ flexWrap: "nowrap" }}>
				<ExIconButton
					aria-label="menu"
					color="primary"
					data-tour="menu"
					edge="start"
					onClick={() => dispatch(toggleSidebar())}
				>
					{sidebarOpen ? <MenuOpenRoundedIcon /> : <MenuRoundedIcon />}
				</ExIconButton>
				<ExTitle color="primary" variant="h6">
					<Link
						color="inherit"
						component={RouterLink}
						// Gone on a small screen, for the search to have the room
						sx={{ display: { xs: "none", md: "inline" } }}
						to="/"
						underline="none"
						noWrap
					>
						On Exactitude In Science
					</Link>
				</ExTitle>
				<Search />
				<TourButton />
				<InfoDialog />
			</Toolbar>
		</ExAppBar>
	);
};
