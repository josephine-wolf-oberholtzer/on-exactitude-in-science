import Box from "@mui/material/Box";
import Pagination from "@mui/material/Pagination";
import Toolbar from "@mui/material/Toolbar";
import { useNavigate, useSearchParams } from "react-router";
import { dropShadow, frostedGlass } from "../../app/frostedGlass";
import { useAppSelector } from "../../app/hooks";
import { useDocumentTitle } from "../../app/useDocumentTitle";
import { entityPath } from "./entityPath";
import { filtersSearch } from "./filters";
import { GraphCanvas } from "./GraphCanvas";
import {
	selectGraphCenter,
	selectGraphPagination,
	selectGraphVertices,
} from "./graphSlice";
import { VideoPlaylist } from "./VideoPlaylist";

export const Graph = () => {
	const [searchParams, setSearchParams] = useSearchParams();
	const page = Number(searchParams.get("page") ?? 1) || 1;
	const navigate = useNavigate();
	const vertices = useAppSelector(selectGraphVertices);
	const center = useAppSelector(selectGraphCenter);
	const { page_count } = useAppSelector(selectGraphPagination);
	useDocumentTitle(center?.name);
	return (
		<>
			<GraphCanvas
				onOpenVertex={(id) => {
					const vertex = vertices.find((candidate) => candidate.id === id);
					if (vertex) {
						// Filters carry over, but not the page
						navigate(
							`${entityPath({ ...vertex, id: vertex.eid })}${filtersSearch(searchParams)}`,
						);
					}
				}}
			/>
			<VideoPlaylist />
			{page_count > 1 && (
				<Box
					// Fixed under the top bar, at the middle, over the graph, which has the
					// pointer but for the pagination itself. The spacer is as tall as the bar.
					sx={{
						alignItems: "center",
						display: "flex",
						flexDirection: "column",
						inset: "0 0 auto 0",
						pointerEvents: "none",
						position: "fixed",
						zIndex: 1,
					}}
				>
					<Toolbar />
					<Pagination
						count={page_count}
						data-tour="pagination"
						onChange={(_, value) =>
							setSearchParams((previous) => {
								previous.set("page", String(value));
								return previous;
							})
						}
						page={page}
						sx={{
							...frostedGlass,
							...dropShadow,
							border: "1px solid #ffffff20",
							borderRadius: "9999px",
							mt: 2,
							p: 0.5,
							pointerEvents: "auto",
						}}
					/>
				</Box>
			)}
		</>
	);
};
