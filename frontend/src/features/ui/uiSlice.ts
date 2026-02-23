import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";

interface UiState {
	loading: boolean;
	sidebarOpen: boolean;
	// The message is kept after closing so that it does not vanish mid-fade
	snackbar: { message: string; open: boolean };
}

const initialState: UiState = {
	loading: false,
	sidebarOpen: false,
	snackbar: { message: "", open: false },
};

export const uiSlice = createSlice({
	initialState,
	name: "ui",
	reducers: {
		closeSnackbar: (state) => {
			state.snackbar.open = false;
		},
		setLoading: (state, action: PayloadAction<boolean>) => {
			state.loading = action.payload;
		},
		setSidebarOpen: (state, action: PayloadAction<boolean>) => {
			state.sidebarOpen = action.payload;
		},
		showSnackbar: (state, action: PayloadAction<string>) => {
			state.snackbar = { message: action.payload, open: true };
		},
		toggleSidebar: (state) => {
			state.sidebarOpen = !state.sidebarOpen;
		},
	},
});

export const {
	closeSnackbar,
	setLoading,
	setSidebarOpen,
	showSnackbar,
	toggleSidebar,
} = uiSlice.actions;

export const selectLoading = (state: RootState) => state.ui.loading;
export const selectSnackbar = (state: RootState) => state.ui.snackbar;
