import FitScreenIcon from "@mui/icons-material/FitScreen";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import { dropShadow, frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { EntityCaption } from "./EntityCaption";
import type { GraphController } from "./GraphController";
import {
	select,
	selectGraphSelection,
	selectGraphVertices,
} from "./graphSlice";
import { setViewport } from "./graphViewport";
import { selectHighlightedEntities } from "./highlightedEntities";
import { openPlaylist } from "./playlistSlice";
import type { GraphSelection } from "./selection";
import {
	selectSimulationEdges,
	selectSimulationVertices,
} from "./simulation/selectors";
import { vertexPlaylist } from "./vertexPlaylist";

/** Whether this browser can make a WebGL context at all. */
const webglAvailable = (): boolean =>
	typeof WebGLRenderingContext !== "undefined";

/**
 * Three.js and the simulation are the heaviest parts of the app, and a page that
 * has no graph to show does not need them, so they load when the first graph is
 * mounted.
 */
const startController = async (
	container: HTMLElement,
	onOpenVertex: (id: string) => void,
	onSelect: (selection: GraphSelection | null) => void,
	onOpenVideos: (id: string) => void,
): Promise<GraphController> => {
	const [
		{ GraphController },
		{ GraphSimulation },
		{ GraphInteraction },
		{ EdgeLayer },
		{ LabelLayer },
		{ VertexLayer },
	] = await Promise.all([
		import("./GraphController"),
		import("./simulation/GraphSimulation"),
		import("./interaction/GraphInteraction"),
		import("./layers/EdgeLayer"),
		import("./layers/LabelLayer"),
		import("./layers/VertexLayer"),
	]);
	const controller = new GraphController(container, new GraphSimulation());
	controller.addLayer(new EdgeLayer(controller.scene));
	controller.addLayer(new VertexLayer(controller.scene));
	controller.addLayer(new LabelLayer(controller.scene));
	new GraphInteraction(controller, { onOpenVertex, onOpenVideos, onSelect });
	return controller;
};

export interface GraphCanvasProps {
	/** Called with the id of a vertex that was double-clicked */
	onOpenVertex?: (id: string) => void;
}

/**
 * The graph in the store, laid out by force and drawn with three.js, filling the
 * viewport behind the page.
 */
export const GraphCanvas = ({ onOpenVertex }: GraphCanvasProps) => {
	const container = useRef<HTMLDivElement>(null);
	const controller = useRef<GraphController | null>(null);
	const [failed, setFailed] = useState(!webglAvailable());
	// Whether the camera is on the whole graph, and following it, as it is until it is moved
	const [fitted, setFitted] = useState(true);
	const vertices = useAppSelector(selectSimulationVertices);
	const edges = useAppSelector(selectSimulationEdges);
	const selection = useAppSelector(selectGraphSelection);
	const highlighted = useAppSelector(selectHighlightedEntities);
	const dispatch = useAppDispatch();
	// What a controller that is still loading should be given when it is ready
	const graphVertices = useAppSelector(selectGraphVertices);
	const latest = useRef({
		edges,
		graphVertices,
		highlighted,
		selection,
		vertices,
	});
	latest.current = { edges, graphVertices, highlighted, selection, vertices };
	// The same, for the callback, which is new every render
	const open = useRef(onOpenVertex);
	open.current = onOpenVertex;

	// One controller for as long as the element is mounted
	useEffect(() => {
		if (failed || container.current === null) {
			return;
		}
		let cancelled = false;
		startController(
			container.current,
			(id) => open.current?.(id),
			(selected) => dispatch(select(selected)),
			(id) => {
				const vertex = latest.current.graphVertices.find((v) => v.id === id);
				const playlist = vertex ? vertexPlaylist(vertex) : null;
				if (playlist) {
					dispatch(openPlaylist(playlist));
				}
			},
		).then(
			(started) => {
				if (cancelled) {
					started.dispose();
					return;
				}
				controller.current = started;
				setViewport(started);
				started.onAutoFitChange = setFitted;
				setFitted(started.autoFit);
				started.setGraph(latest.current.vertices, latest.current.edges);
				started.setSelection(latest.current.selection);
				started.setHighlight(
					latest.current.highlighted.vertexIds,
					latest.current.highlighted.edgeKeys,
				);
			},
			(error) => {
				if (!cancelled) {
					console.error("Could not start the graph renderer", error);
					setFailed(true);
				}
			},
		);
		return () => {
			cancelled = true;
			if (controller.current) setViewport(null);
			controller.current?.dispose();
			controller.current = null;
		};
	}, [failed, dispatch]);

	useEffect(() => {
		controller.current?.setGraph(vertices, edges);
	}, [vertices, edges]);

	useEffect(() => {
		controller.current?.setHighlight(
			highlighted.vertexIds,
			highlighted.edgeKeys,
		);
	}, [highlighted]);

	// After the graph, which a new one clears the selection of
	useEffect(() => {
		controller.current?.setSelection(selection);
	}, [selection]);

	return (
		<Box
			// Over the page, which lets it through, but for what is interactive
			sx={{ inset: 0, position: "fixed", zIndex: 0 }}
		>
			<Box
				aria-label="Graph"
				ref={container}
				role="img"
				sx={{ inset: 0, position: "absolute" }}
			>
				{failed && (
					<Typography color="textSecondary" sx={{ p: 2 }}>
						The graph needs WebGL, which this browser does not have.
					</Typography>
				)}
			</Box>
			{!failed && (
				<Box
					// The caption of the selection, and the button, at the bottom right, the
					// caption to the left of the button. The graph has the pointer, but for them.
					sx={{
						alignItems: "flex-end",
						bottom: 16,
						display: "flex",
						gap: 1,
						maxWidth: "calc(100% - 32px)",
						pointerEvents: "none",
						position: "absolute",
						right: 16,
					}}
				>
					<EntityCaption />
					<Tooltip title="Reset view">
						{/* A disabled button takes no pointer events, so the tooltip needs a span to hang on */}
						<Box component="span" sx={{ flexShrink: 0, pointerEvents: "auto" }}>
							<IconButton
								aria-label="Reset view"
								disabled={fitted}
								onClick={() => controller.current?.resetView()}
								sx={{
									...frostedGlass,
									...dropShadow,
									"&:hover": { backgroundColor: "#000000b0" },
								}}
							>
								<FitScreenIcon />
							</IconButton>
						</Box>
					</Tooltip>
				</Box>
			)}
		</Box>
	);
};
