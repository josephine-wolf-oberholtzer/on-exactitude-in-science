import {
	combineReducers,
	configureStore,
	type ThunkAction,
	type UnknownAction,
} from "@reduxjs/toolkit";
import { api } from "../api/api";
import { graphSlice } from "../features/graph/graphSlice";
import { highlightPreviewSlice } from "../features/graph/highlightSlice";
import { playlistSlice } from "../features/graph/playlistSlice";
import { tourSlice } from "../features/tour/tourSlice";
import { uiSlice } from "../features/ui/uiSlice";

const rootReducer = combineReducers({
	[api.reducerPath]: api.reducer,
	[graphSlice.name]: graphSlice.reducer,
	[highlightPreviewSlice.name]: highlightPreviewSlice.reducer,
	[playlistSlice.name]: playlistSlice.reducer,
	[tourSlice.name]: tourSlice.reducer,
	[uiSlice.name]: uiSlice.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

/**
 * Build a store. A factory, rather than a singleton, so that tests can have
 * a fresh one each.
 */
export const setupStore = (preloadedState?: Partial<RootState>) =>
	configureStore({
		middleware: (getDefaultMiddleware) =>
			getDefaultMiddleware().concat(api.middleware),
		preloadedState,
		reducer: rootReducer,
	});

export type AppStore = ReturnType<typeof setupStore>;
export type AppDispatch = AppStore["dispatch"];
export type AppThunk<Result = void> = ThunkAction<
	Result,
	RootState,
	unknown,
	UnknownAction
>;
