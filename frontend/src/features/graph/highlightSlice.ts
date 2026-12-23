import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";
import type { FilterCategory } from "./filters";
import { setLocality } from "./graphSlice";

/** A filter value to light up what has it in the graph */
export interface HighlightPreview {
	category: FilterCategory;
	value: string;
}

/**
 * The sidebar chip that the pointer is over, whose value is lit up in the graph
 * for as long as it is there. Unlike the filters, which narrow what is loaded and
 * live in the URL, this only marks what is there, and is not kept anywhere but
 * here.
 */
export const highlightPreviewSlice = createSlice({
	extraReducers: (builder) => {
		// The chip is gone with the graph it counted, and so is its pointer
		builder.addCase(setLocality, () => null);
	},
	initialState: null as HighlightPreview | null,
	name: "highlightPreview",
	reducers: {
		setHighlightPreview: (
			_state,
			action: PayloadAction<HighlightPreview | null>,
		) => action.payload,
	},
});

export const { setHighlightPreview } = highlightPreviewSlice.actions;

export const selectHighlightPreview = (state: RootState) =>
	state.highlightPreview;
