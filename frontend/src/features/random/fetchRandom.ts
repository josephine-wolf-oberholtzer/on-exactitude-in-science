import { api, type EntityResponse, type RandomArgs } from "../../api/api";
import { describeError } from "../../api/describeError";
import type { AppThunk } from "../../app/store";
import { setLoading, showSnackbar } from "../ui/uiSlice";

/**
 * Fetch a random entity, showing the loading overlay while it is in flight
 * and a snackbar if it fails. Resolves to ``undefined`` on failure or abort.
 *
 * Aborting cancels the request and clears loading at once, as in
 * ``fetchGraph``.
 */
export const fetchRandom =
	(
		args: RandomArgs,
		signal?: AbortSignal,
	): AppThunk<Promise<EntityResponse | undefined>> =>
	async (dispatch) => {
		if (signal?.aborted) return undefined;
		dispatch(setLoading(true));
		// Never reuse a previous answer
		const request = dispatch(
			api.endpoints.getRandom.initiate(args, { forceRefetch: true }),
		);
		const onAbort = () => {
			request.abort();
			dispatch(setLoading(false));
		};
		signal?.addEventListener("abort", onAbort);
		try {
			const entity = await request.unwrap();
			return signal?.aborted ? undefined : entity;
		} catch (error) {
			if (!signal?.aborted) {
				dispatch(
					showSnackbar(describeError(error, "Could not find a random entity.")),
				);
			}
			return undefined;
		} finally {
			signal?.removeEventListener("abort", onAbort);
			request.unsubscribe();
			if (!signal?.aborted) dispatch(setLoading(false));
		}
	};
