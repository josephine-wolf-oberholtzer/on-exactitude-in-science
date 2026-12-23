import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { LocalityResponse } from "../../api/api";
import type { RootState } from "../../app/store";

export type Video = NonNullable<
	LocalityResponse["vertices"][number]["videos"]
>[number];

/** A vertex's videos, for the player */
export interface Playlist {
	/** The names of its artists, if it has any */
	artists?: string | null;
	/** What kind of vertex it is: "release" or "master" */
	label: string;
	name: string;
	/** The route of the vertex's locality */
	path: string;
	videos: Video[];
	year?: number | null;
}

/**
 * The playlist that is up over the graph, if any. It is not tied to the
 * selection: it stays through the graph changing, until it is closed or another
 * vertex's videos are opened in its place.
 */
export const playlistSlice = createSlice({
	initialState: null as Playlist | null,
	name: "playlist",
	reducers: {
		closePlaylist: () => null,
		openPlaylist: (_state, action: PayloadAction<Playlist>) => action.payload,
	},
});

export const { closePlaylist, openPlaylist } = playlistSlice.actions;

export const selectPlaylist = (state: RootState) => state.playlist;
