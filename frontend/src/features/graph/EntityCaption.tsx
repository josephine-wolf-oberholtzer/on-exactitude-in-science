import ArrowForwardIosRoundedIcon from "@mui/icons-material/ArrowForwardIosRounded";
import LaunchIcon from "@mui/icons-material/Launch";
import SwapHorizRoundedIcon from "@mui/icons-material/SwapHorizRounded";
import YouTubeIcon from "@mui/icons-material/YouTube";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { LocalityResponse } from "../../api/api";
import { dropShadow, frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { discogsUrl } from "./discogsUrl";
import { openPlaylist } from "./playlistSlice";
import { selectSelectedEntity } from "./selectedEntity";
import { ALIAS_OF } from "./simulation/input";
import { vertexPlaylist } from "./vertexPlaylist";

type Vertex = LocalityResponse["vertices"][number];

/** Edges that say what one vertex is to another, and are read "is a" */
export const IS_A_EDGE_NAMES: readonly string[] = [
	"Member Of",
	"Subsidiary Of",
	"Subrelease Of",
];

/**
 * Widest a name goes before it is cut short, in pixels, by the width of the screen.
 * A lone vertex has the room to itself, and an edge has three names to share it.
 */
const VERTEX_NAME_WIDTHS = { xs: 160, sm: 280, md: 400, lg: 520, xl: 640 };
const EDGE_NAME_WIDTHS = { xs: 64, sm: 120, md: 180, lg: 260, xl: 340 };

/** The small line over a name. One line, and a block, so that every part's has the same height. */
const Overline = ({ children }: { children: ReactNode }) => (
	<Typography
		color="textSecondary"
		noWrap
		sx={{ display: "block" }}
		variant="overline"
	>
		{children}
	</Typography>
);

const Name = ({
	children,
	maxWidth,
}: {
	children: ReactNode;
	maxWidth: typeof VERTEX_NAME_WIDTHS;
}) => (
	<Typography noWrap sx={{ maxWidth }} variant="h6">
		{children}
	</Typography>
);

/**
 * A part of the caption: what is said of it over its name at the top, and its
 * name at the bottom, whatever the other parts have in between, as the parts are
 * as tall as the tallest.
 */
const PART = {
	display: "flex",
	flexDirection: "column",
	justifyContent: "space-between",
	minWidth: 0,
} as const;

const VertexCaption = ({
	maxWidth,
	showVideos = false,
	vertex,
}: {
	maxWidth: typeof VERTEX_NAME_WIDTHS;
	/** Whether to show that the vertex has videos, if it does */
	showVideos?: boolean;
	vertex: Vertex;
}) => {
	const dispatch = useAppDispatch();
	const details = [
		typeof vertex.year === "number" ? String(vertex.year) : null,
		vertex.title,
		vertex.position,
	].filter((detail): detail is string => Boolean(detail));
	const link = (
		<Link
			href={discogsUrl(vertex)}
			rel="noopener noreferrer"
			// The caption lets the graph have its pointer, but for its links
			sx={{ pointerEvents: "auto" }}
			target="_blank"
			underline="hover"
		>
			{vertex.name}
			{/* In the link, so it is a part of what is clicked, after the name */}
			<LaunchIcon
				aria-hidden
				sx={{ fontSize: "0.85em", ml: 0.5, verticalAlign: "-0.1em" }}
			/>
		</Link>
	);
	return (
		<Box sx={PART}>
			<Box>
				<Overline>{vertex.label}</Overline>
				{/* The artists of a release, master or track, on a line of their own */}
				{vertex.artists ? (
					<Typography
						color="textSecondary"
						noWrap
						// Overline lines are tall, and this one is drawn up under the kind's
						sx={{ display: "block", maxWidth, mt: -1 }}
						variant="overline"
					>
						{vertex.artists}
					</Typography>
				) : null}
				{/* The year, a track's release, and its place on it ("A2" or "3"), on a
				    line of their own, with what there is of them */}
				{details.length ? (
					<Typography
						color="textSecondary"
						noWrap
						// Overline lines are tall, and this one is drawn up under the kind's
						sx={{ display: "block", maxWidth, mt: -1 }}
						variant="overline"
					>
						{details.join(" · ")}
					</Typography>
				) : null}
			</Box>
			{showVideos && vertex.videos?.length ? (
				// The icon is after the link, not in it, and is kept whole when the name
				// is cut short
				<Stack
					direction="row"
					spacing={0.75}
					sx={{ alignItems: "center", maxWidth }}
				>
					<Typography noWrap sx={{ minWidth: 0 }} variant="h6">
						{link}
					</Typography>
					<IconButton
						aria-label="Videos"
						data-tour="videos"
						onClick={() => {
							const playlist = vertexPlaylist(vertex);
							if (playlist) {
								dispatch(openPlaylist(playlist));
							}
						}}
						size="small"
						// The caption lets the graph have its pointer, but for its controls
						sx={{
							color: "text.secondary",
							flexShrink: 0,
							pointerEvents: "auto",
						}}
					>
						<YouTubeIcon fontSize="small" />
					</IconButton>
				</Stack>
			) : (
				<Name maxWidth={maxWidth}>{link}</Name>
			)}
		</Box>
	);
};

const EdgeCaption = ({ name }: { name: string }) => (
	<Box sx={PART}>
		<Overline>{IS_A_EDGE_NAMES.includes(name) ? "is a" : "\u00a0"}</Overline>
		<Name maxWidth={EDGE_NAME_WIDTHS}>{name}</Name>
	</Box>
);

/**
 * What joins the parts of an edge's caption, and which way it points. It is set
 * as the names are: under a line of the height of an overline, and in one as tall
 * as a name's, with the icon in the middle of it.
 */
const Joint = ({ both }: { both: boolean }) => (
	<Box aria-hidden sx={{ ...PART, color: "text.secondary", flexShrink: 0 }}>
		<Overline>{"\u00a0"}</Overline>
		<Typography
			component="div"
			sx={(theme) => ({
				alignItems: "center",
				display: "flex",
				height: `${theme.typography.h6.lineHeight}em`,
			})}
			variant="h6"
		>
			{both ? (
				<SwapHorizRoundedIcon fontSize="small" />
			) : (
				<ArrowForwardIosRoundedIcon fontSize="small" />
			)}
		</Typography>
	</Box>
);

/**
 * The name of the selected vertex, linked to its page on Discogs, or for a
 * selected edge, what it says, between the two vertices it joins.
 */
export const EntityCaption = () => {
	const entity = useAppSelector(selectSelectedEntity);
	if (entity === null) {
		return null;
	}
	return (
		<Stack
			aria-label="Selection"
			data-tour="caption"
			aria-live="polite"
			direction="row"
			role="region"
			spacing={1.5}
			sx={{
				...frostedGlass,
				...dropShadow,
				alignItems: "stretch",
				border: "1px solid #ffffff20",
				borderRadius: "20px",
				maxWidth: "100%",
				minWidth: 0,
				px: 2,
				py: 0.5,
			}}
		>
			{entity.kind === "vertex" ? (
				<VertexCaption
					maxWidth={VERTEX_NAME_WIDTHS}
					showVideos
					vertex={entity.vertex}
				/>
			) : (
				<>
					<VertexCaption maxWidth={EDGE_NAME_WIDTHS} vertex={entity.from} />
					<Joint
						both={entity.edge.name === ALIAS_OF || entity.edge.direction === 0}
					/>
					<EdgeCaption name={entity.edge.name} />
					<Joint
						both={entity.edge.name === ALIAS_OF || entity.edge.direction === 0}
					/>
					<VertexCaption maxWidth={EDGE_NAME_WIDTHS} vertex={entity.to} />
				</>
			)}
		</Stack>
	);
};
