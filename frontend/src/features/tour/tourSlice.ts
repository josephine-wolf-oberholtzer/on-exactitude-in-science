import { createSlice } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";
import { STEPS } from "./steps";

interface TourState {
	active: boolean;
	step: number;
}

const initialState: TourState = { active: false, step: 0 };

export const tourSlice = createSlice({
	initialState,
	name: "tour",
	reducers: {
		back: (state) => {
			state.step = Math.max(state.step - 1, 0);
		},
		end: () => initialState,
		// Past the last step is the end
		next: (state) => {
			if (state.step + 1 >= STEPS.length) return initialState;
			state.step += 1;
		},
		start: () => ({ ...initialState, active: true }),
	},
});

export const { back, end, next, start } = tourSlice.actions;

/** The ``tour`` name of the sidebar section that the tour holds open, if any */
export const selectTourSection = (state: RootState) =>
	state.tour.active ? STEPS[state.tour.step]?.open : undefined;

export const selectTour = (state: RootState) => state.tour;
