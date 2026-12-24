import type { LocalityResponse } from "../../api/api";
import { entityPath } from "./entityPath";
import type { Playlist } from "./playlistSlice";

/** The playlist of a vertex's videos, for the player, or null if it has none */
export const vertexPlaylist = (
	vertex: LocalityResponse["vertices"][number],
): Playlist | null =>
	vertex.videos?.length
		? {
				artists: vertex.artists,
				label: vertex.label,
				name: vertex.name,
				path: entityPath({ ...vertex, id: vertex.eid }),
				videos: vertex.videos,
				year: vertex.year,
			}
		: null;
