import Alert from "@mui/material/Alert";
import Typography from "@mui/material/Typography";
import type { RouteObject } from "react-router";
import { Graph } from "../features/graph/Graph";
import { graphLoader } from "../features/graph/graphLoader";
import { randomLoader } from "../features/random/randomLoader";
import { Loading } from "../features/ui/Loading";
import { Layout } from "./Layout";
import type { AppStore } from "./store";

/**
 * Build the route tree. A factory because the loaders need the store.
 */
export const createRoutes = (store: AppStore): RouteObject[] => {
	const graphRoute = {
		element: <Graph />,
		errorElement: <Alert severity="error">Not a valid entity.</Alert>,
		loader: graphLoader(store),
	};
	const randomRoute = {
		element: <Alert severity="warning">No random entity found.</Alert>,
		errorElement: <Alert severity="error">Not a valid entity.</Alert>,
		loader: randomLoader(store),
	};
	return [
		{
			children: [
				{
					element: <Graph />,
					errorElement: <Alert severity="error">Not a valid entity.</Alert>,
					index: true,
					loader: randomLoader(store),
				},
				{ ...graphRoute, path: ":label/:eid" },
				// A track shares its release's ID, so it is addressed by its index
				{ ...graphRoute, path: "release/:eid/track/:index" },
				{ ...randomRoute, path: "random" },
				{ ...randomRoute, path: "random/:label" },
				{
					element: <Typography variant="h5">Page not found</Typography>,
					path: "*",
				},
			],
			element: <Layout />,
			// Shown while the loaders for the first render are running
			HydrateFallback: Loading,
			path: "/",
		},
	];
};
