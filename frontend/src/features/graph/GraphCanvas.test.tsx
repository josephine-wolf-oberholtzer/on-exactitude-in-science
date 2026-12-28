import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type RootState, setupStore } from "../../app/store";
import { GraphCanvas } from "./GraphCanvas";
import { initialState, setLocality } from "./graphSlice";
import { setHighlightPreview } from "./highlightSlice";

// Neither three.js nor the simulation can run in jsdom, and are not what is tested
const controllers = vi.hoisted(
	() =>
		[] as {
			addLayer: ReturnType<typeof vi.fn>;
			autoFit: boolean;
			dispose: ReturnType<typeof vi.fn>;
			onAutoFitChange: ((autoFit: boolean) => void) | undefined;
			resetView: ReturnType<typeof vi.fn>;
			setGraph: ReturnType<typeof vi.fn>;
			setHighlight: ReturnType<typeof vi.fn>;
			setSelection: ReturnType<typeof vi.fn>;
		}[],
);

vi.mock("./GraphController", () => ({
	GraphController: class {
		addLayer = vi.fn();
		autoFit = true;
		dispose = vi.fn();
		onAutoFitChange: ((autoFit: boolean) => void) | undefined;
		resetView = vi.fn();
		scene = {};
		setGraph = vi.fn();
		setHighlight = vi.fn();
		setSelection = vi.fn();
		constructor() {
			controllers.push(this);
		}
	},
}));
const interactions = vi.hoisted(
	() =>
		[] as {
			onOpenVertex?: (id: string) => void;
			onSelect?: (selection: unknown) => void;
		}[],
);
vi.mock("./interaction/GraphInteraction", () => ({
	GraphInteraction: class {
		constructor(
			_controller: unknown,
			options: { onOpenVertex?: () => void; onSelect?: () => void },
		) {
			interactions.push(options);
		}
	},
}));
vi.mock("./layers/EdgeLayer", () => ({ EdgeLayer: class {} }));
vi.mock("./layers/LabelLayer", () => ({ LabelLayer: class {} }));
vi.mock("./layers/VertexLayer", () => ({ VertexLayer: class {} }));
vi.mock("./simulation/GraphSimulation", () => ({ GraphSimulation: class {} }));

beforeEach(() => {
	controllers.length = 0;
	interactions.length = 0;
	vi.stubGlobal("WebGLRenderingContext", class {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const locality = {
	...initialState,
	edges: [{ direction: 1, name: "Member Of", that_id: "a2", this_id: "a1" }],
	id: "a1",
	vertices: [
		{
			child_count: 2,
			distance: 0,
			eid: 1,
			id: "a1",
			label: "artist",
			name: "A",
		},
		{ distance: 1, eid: 2, id: "a2", label: "artist", name: "B" },
	],
} satisfies RootState["graph"];

const mount = (
	preloaded?: Partial<RootState>,
	strict = false,
	onOpenVertex?: (id: string) => void,
) => {
	const store = setupStore(preloaded);
	const tree = (
		<Provider store={store}>
			<GraphCanvas onOpenVertex={onOpenVertex} />
		</Provider>
	);
	const result = render(strict ? <StrictMode>{tree}</StrictMode> : tree);
	return { ...result, store };
};

describe("GraphCanvas", () => {
	it("starts a controller, and gives it the graph in the store", async () => {
		mount({ graph: locality });
		await waitFor(() => expect(controllers).toHaveLength(1));
		await waitFor(() => expect(controllers[0].setGraph).toHaveBeenCalled());
		const [vertices, edges] = controllers[0].setGraph.mock.calls.at(-1) ?? [];
		expect(vertices).toEqual([
			{
				childCount: 2,
				distance: 0,
				id: "a1",
				hasMore: false,
				hasVideos: false,
				name: "A",
				shape: 2,
			},
			{
				childCount: 0,
				distance: 1,
				id: "a2",
				hasMore: false,
				hasVideos: false,
				name: "B",
				shape: 2,
			},
		]);
		expect(edges).toEqual([
			{
				alias: false,
				key: "a1|a2|1|Member Of",
				name: "Member Of",
				source: "a1",
				target: "a2",
			},
		]);
	});

	it("draws the edges, the vertices and their labels", async () => {
		mount();
		await waitFor(() => expect(controllers).toHaveLength(1));
		expect(controllers[0].addLayer).toHaveBeenCalledTimes(3);
	});

	it("gives it each new graph", async () => {
		const { store } = mount();
		await waitFor(() => expect(controllers).toHaveLength(1));
		act(() => {
			store.dispatch(setLocality({ ...locality, id: "a1" }));
		});
		await waitFor(() =>
			expect(controllers[0].setGraph.mock.calls.at(-1)?.[0]).toHaveLength(2),
		);
	});

	it("offers to reset the view only once the camera has been moved", async () => {
		const user = userEvent.setup();
		mount();
		await waitFor(() => expect(controllers).toHaveLength(1));
		const button = screen.getByRole("button", { name: "Reset view" });
		expect(button).toBeDisabled();

		act(() => controllers[0].onAutoFitChange?.(false));
		expect(button).toBeEnabled();
		await user.click(button);
		expect(controllers[0].resetView).toHaveBeenCalledTimes(1);

		act(() => controllers[0].onAutoFitChange?.(true));
		expect(button).toBeDisabled();
	});

	it("passes a vertex that was opened on to its caller", async () => {
		const onOpenVertex = vi.fn();
		mount(undefined, false, onOpenVertex);
		await waitFor(() => expect(interactions).toHaveLength(1));
		interactions[0].onOpenVertex?.("a2");
		expect(onOpenVertex).toHaveBeenCalledWith("a2");
	});

	it("stores what is clicked as the selection, and gives it to the controller", async () => {
		const { store } = mount({ graph: locality });
		await waitFor(() => expect(interactions).toHaveLength(1));
		await waitFor(() => expect(controllers[0].setSelection).toHaveBeenCalled());
		expect(controllers[0].setSelection).toHaveBeenLastCalledWith(null);

		act(() => interactions[0].onSelect?.({ id: "a2", kind: "vertex" }));
		expect(store.getState().graph.selection).toEqual({
			id: "a2",
			kind: "vertex",
		});
		expect(controllers[0].setSelection).toHaveBeenLastCalledWith({
			id: "a2",
			kind: "vertex",
		});
		act(() => interactions[0].onSelect?.(null));
		expect(store.getState().graph.selection).toBeNull();
		expect(controllers[0].setSelection).toHaveBeenLastCalledWith(null);
	});

	it("gives the controller what the sidebar chip under the pointer lights up", async () => {
		const { store } = mount({ graph: locality });
		await waitFor(() =>
			expect(controllers[0]?.setHighlight).toHaveBeenCalled(),
		);
		expect(controllers[0].setHighlight).toHaveBeenLastCalledWith([], []);
		act(() => {
			store.dispatch(
				setHighlightPreview({ category: "labels", value: "artist" }),
			);
		});
		expect(controllers[0].setHighlight).toHaveBeenLastCalledWith(
			["a1", "a2"],
			[],
		);
	});

	it("gives a selection that was there before the controller started to it", async () => {
		mount({
			graph: { ...locality, selection: { id: "a2", kind: "vertex" } },
		});
		await waitFor(() => expect(controllers).toHaveLength(1));
		await waitFor(() =>
			expect(controllers[0].setSelection).toHaveBeenLastCalledWith({
				id: "a2",
				kind: "vertex",
			}),
		);
	});

	it("disposes the controller when it unmounts", async () => {
		const { unmount } = mount();
		await waitFor(() => expect(controllers).toHaveLength(1));
		unmount();
		expect(controllers[0].dispose).toHaveBeenCalledTimes(1);
	});

	it("leaves no controller running when strict mode mounts it twice", async () => {
		const { unmount } = mount(undefined, true);
		await waitFor(() => expect(controllers.length).toBeGreaterThan(0));
		unmount();
		await waitFor(() =>
			expect(controllers.every((c) => c.dispose.mock.calls.length === 1)).toBe(
				true,
			),
		);
	});

	it("says so when the renderer cannot start", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.doMock("./GraphController", () => ({
			GraphController: class {
				constructor() {
					throw new Error("no context");
				}
			},
		}));
		vi.resetModules();
		const { GraphCanvas: Fresh } = await import("./GraphCanvas");
		render(
			<Provider store={setupStore()}>
				<Fresh />
			</Provider>,
		);
		expect(await screen.findByText(/needs WebGL/)).toBeInTheDocument();
		expect(error).toHaveBeenCalled();
		vi.doUnmock("./GraphController");
	});

	it("says so, and loads nothing, without WebGL", () => {
		vi.unstubAllGlobals();
		mount();
		expect(screen.getByText(/needs WebGL/)).toBeInTheDocument();
		expect(controllers).toHaveLength(0);
		expect(screen.queryByRole("button", { name: "Reset view" })).toBeNull();
	});
});
