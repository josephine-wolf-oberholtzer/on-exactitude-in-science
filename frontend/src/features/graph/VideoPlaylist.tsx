import CloseIcon from "@mui/icons-material/Close";
import RoomIcon from "@mui/icons-material/Room";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router";
import { dropShadow, frostedGlass } from "../../app/frostedGlass";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { filtersSearch } from "./filters";
import { closePlaylist, selectPlaylist, type Video } from "./playlistSlice";
import { youtubeEmbedUrl } from "./youtube";

/**
 * A player, and the videos in a list by name. The player shows the first, and
 * whichever is clicked, which then plays.
 */
const Playlist = ({ videos }: { videos: readonly Video[] }) => {
	const [current, setCurrent] = useState(0);
	// Only a click on a name plays, and the one that is first when it opens waits
	const [played, setPlayed] = useState(false);
	const video = videos[current];
	const embed = video ? youtubeEmbedUrl(video.url, played) : null;
	return (
		<>
			<Box
				sx={{
					aspectRatio: "16 / 9",
					backgroundColor: "black",
					borderRadius: 1,
					overflow: "hidden",
					width: "100%",
				}}
			>
				{embed ? (
					<Box
						allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
						allowFullScreen
						component="iframe"
						referrerPolicy="strict-origin-when-cross-origin"
						src={embed}
						sx={{ border: 0, display: "block", height: "100%", width: "100%" }}
						title={video?.title}
					/>
				) : (
					<Box
						sx={{
							alignItems: "center",
							display: "flex",
							height: "100%",
							justifyContent: "center",
						}}
					>
						<Typography color="textSecondary">
							This video can't be shown here.{" "}
							{video && (
								<Link
									href={video.url}
									rel="noopener noreferrer"
									target="_blank"
								>
									Open it
								</Link>
							)}
						</Typography>
					</Box>
				)}
			</Box>
			<List aria-label="Videos" dense sx={{ maxHeight: 240, overflow: "auto" }}>
				{videos.map((item, index) => (
					<ListItemButton
						key={item.url}
						onClick={() => {
							setCurrent(index);
							setPlayed(true);
						}}
						selected={index === current}
					>
						<ListItemText primary={item.title} />
					</ListItemButton>
				))}
			</List>
		</>
	);
};

/**
 * A small line under the name, drawn up under the line before it, by ``lift``
 * spacing units, as overline lines are tall
 */
const Overline = ({
	children,
	lift = 1,
}: {
	children: string;
	lift?: number;
}) => (
	<Typography
		color="textSecondary"
		noWrap
		sx={{ display: "block", mt: -lift }}
		variant="overline"
	>
		{children}
	</Typography>
);

/**
 * A floating panel over the right of the graph with a YouTube player and the
 * playlist of videos, by name, for a vertex. It stays up until it is closed or
 * another's videos replace it.
 */
export const VideoPlaylist = () => {
	const playlist = useAppSelector(selectPlaylist);
	const dispatch = useAppDispatch();
	const [searchParams] = useSearchParams();
	if (!playlist) {
		return null;
	}
	return (
		<Box
			// Fixed under the top bar, at the right, over the graph, which has the
			// pointer but for the panel itself. The spacer is as tall as the bar.
			sx={{
				inset: "0 0 auto auto",
				pointerEvents: "none",
				position: "fixed",
				zIndex: 1,
			}}
		>
			<Toolbar />
			<Box
				aria-labelledby="video-playlist-title"
				component="section"
				sx={{
					...frostedGlass,
					...dropShadow,
					border: "1px solid #ffffff20",
					borderRadius: 2,
					m: 2,
					maxWidth: "calc(100vw - 32px)",
					p: 1.5,
					pointerEvents: "auto",
					width: 400,
				}}
			>
				<Box sx={{ alignItems: "flex-start", display: "flex", mb: 1 }}>
					{/* The kind, the artists and the year are under the name, in a line, and not
					    in its link */}
					<Box sx={{ flexGrow: 1, minWidth: 0 }}>
						<Typography
							id="video-playlist-title"
							noWrap
							sx={{ minWidth: 0 }}
							variant="subtitle1"
						>
							<Link
								color="inherit"
								component={RouterLink}
								to={`${playlist.path}${filtersSearch(searchParams)}`}
								underline="hover"
							>
								{playlist.name}
								{/* In the link, so it is a part of what is clicked, after the name */}
								<RoomIcon
									aria-hidden
									sx={{ fontSize: "0.85em", ml: 0.5, verticalAlign: "-0.1em" }}
								/>
							</Link>
						</Typography>
						<Overline lift={0.5}>
							{[
								playlist.label,
								typeof playlist.year === "number" ? playlist.year : null,
								playlist.artists,
							]
								.filter(
									(part) => part !== null && part !== undefined && part !== "",
								)
								.join(" · ")}
						</Overline>
					</Box>
					<IconButton
						aria-label="Close"
						onClick={() => dispatch(closePlaylist())}
						size="small"
					>
						<CloseIcon fontSize="small" />
					</IconButton>
				</Box>
				{/* Keyed, so that another vertex's videos start from the first */}
				<Playlist
					key={`${playlist.name}:${playlist.videos[0]?.url}`}
					videos={playlist.videos}
				/>
			</Box>
		</Box>
	);
};
