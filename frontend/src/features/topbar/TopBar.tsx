import MenuRoundedIcon from "@mui/icons-material/Menu";
import MenuOpenRoundedIcon from "@mui/icons-material/MenuOpen";
import AppBar from "@mui/material/AppBar";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import { styled } from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router";
import { frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { Search } from "../search/Search";
import { toggleSidebar } from "../ui/uiSlice";

// ``&&`` raises specificity: AppBar's own background rule would otherwise win
const ExAppBar = styled(AppBar)(({ theme }) => ({
	"&&": {
		...frostedGlass,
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
					<Link color="inherit" component={RouterLink} to="/" underline="none">
						On Exactitude In Science
					</Link>
				</ExTitle>
				<Search />
			</Toolbar>
		</ExAppBar>
	);
};
