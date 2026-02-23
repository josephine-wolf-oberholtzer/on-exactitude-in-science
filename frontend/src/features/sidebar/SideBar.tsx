import Box from "@mui/material/Box";
import Drawer from "@mui/material/Drawer";
import List from "@mui/material/List";
import Toolbar from "@mui/material/Toolbar";
import { useState } from "react";
import { VERTEX_LABEL_NAMES } from "../../api/api";
import { dropShadow, frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { toggleSidebar } from "../ui/uiSlice";
import { FilterSection } from "./FilterSection";
import { GraphSection } from "./GraphSection";
import { MainReleasesCheckbox } from "./MainReleasesCheckbox";
import { OpSwitch } from "./OpSwitch";
import { ResizeHandle } from "./ResizeHandle";
import { YearsSection } from "./YearsSection";

const DEFAULT_WIDTH = 280;
const MIN_WIDTH = 240;
const MAX_WIDTH = 640;

const capitalize = (value: string) =>
	value.charAt(0).toUpperCase() + value.slice(1);

export const SideBar = () => {
	const dispatch = useAppDispatch();
	const sidebarOpen = useAppSelector((state) => state.ui.sidebarOpen);
	const [width, setWidth] = useState(DEFAULT_WIDTH);
	return (
		<Drawer
			onClose={() => dispatch(toggleSidebar())}
			open={sidebarOpen}
			slotProps={{
				// The contents scroll in a box of their own, so that the resize handle
				// stays put on the paper's edge
				paper: {
					sx: {
						...frostedGlass,
						...dropShadow,
						overflowY: "hidden",
						p: 0,
						width,
					},
				},
			}}
			variant="persistent"
		>
			<Box sx={{ height: "100%", overflowY: "auto" }}>
				<Toolbar />
				<MainReleasesCheckbox />
				<List disablePadding>
					<FilterSection category="countries" title="Countries" />
					<FilterSection category="formats" title="Formats">
						<OpSwitch category="formats" />
					</FilterSection>
					<FilterSection category="genres" title="Genres" />
					<FilterSection
						alwaysShow={VERTEX_LABEL_NAMES}
						category="labels"
						display={capitalize}
						title="Labels"
					/>
					<FilterSection category="roles" suggestCenterValues title="Roles" />
					<FilterSection category="styles" title="Styles">
						<OpSwitch category="styles" />
					</FilterSection>
					<YearsSection />
					<GraphSection />
				</List>
			</Box>
			<ResizeHandle
				max={MAX_WIDTH}
				min={MIN_WIDTH}
				onChange={setWidth}
				width={width}
			/>
		</Drawer>
	);
};
