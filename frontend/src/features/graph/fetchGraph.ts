import { api, type LocalityArgs } from "../../api/api";
import { describeError } from "../../api/describeError";
import type { AppThunk } from "../../app/store";
import { setLoading, showSnackbar } from "../ui/uiSlice";
import { setLocality } from "./graphSlice";

/**
 * Fetch a locality into the graph slice, showing the loading overlay while
 * it is in flight and a snackbar if it fails.
 *
 * If the signal aborts (the user navigated elsewhere), the request is
 * cancelled and loading is cleared at once, before whatever navigation
 * caused the abort can start its own request. A failed or cancelled request
 * leaves the previous graph in place.
 */
export const fetchGraph =
	(args: LocalityArgs, signal?: AbortSignal): AppThunk<Promise<void>> =>
	async (dispatch) => {
		if (signal?.aborted) return;
		dispatch(setLoading(true));
		const request = dispatch(api.endpoints.getLocality.initiate(args));
		const onAbort = () => {
			request.abort();
			dispatch(setLoading(false));
		};
		signal?.addEventListener("abort", onAbort);
		try {
			const locality = await request.unwrap();
			if (signal?.aborted) return;
			dispatch(setLocality(locality));
		} catch (error) {
			if (signal?.aborted) return;
			dispatch(
				showSnackbar(describeError(error, "Could not load this entity.")),
			);
		} finally {
			signal?.removeEventListener("abort", onAbort);
			request.unsubscribe();
			if (!signal?.aborted) dispatch(setLoading(false));
		}
	};
