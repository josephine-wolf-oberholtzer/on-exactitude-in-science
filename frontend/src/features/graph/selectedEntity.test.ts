import { describe, expect, it } from "vitest";
import type { LocalityResponse } from "../../api/api";
import { setupStore } from "../../app/store";
import { select, setLocality } from "./graphSlice";
import { isPassiveRole, selectSelectedEntity } from "./selectedEntity";
import { edgeKey } from "./simulation/input";

type Edge = LocalityResponse["edges"][number];

const locality = (edges: Edge[]): LocalityResponse => ({
	countries: [],
	edge_counts: {},
	edges,
	formats: [],
	genres: [],
	id: "a1",
	pagination: { page: 1, page_count: 1, page_size: 49, total: 1 },
	styles: [],
	vertices: [
		{ distance: 0, eid: 1, id: "a1", label: "artist", name: "Björk" },
		{ distance: 1, eid: 2, id: "a2", label: "artist", name: "Debut Band" },
		{
			distance: 1,
			eid: 3,
			id: "r3",
			label: "release",
			name: "Debut",
			year: 1993,
		},
	],
});

const store = (edges: Edge[] = []) => {
	const s = setupStore();
	s.dispatch(setLocality(locality(edges)));
	return s;
};

describe("selectSelectedEntity", () => {
	it("is null with nothing selected", () => {
		const s = store();
		s.dispatch(select(null));
		expect(selectSelectedEntity(s.getState())).toBeNull();
	});

	it("finds a selected vertex", () => {
		const s = store();
		s.dispatch(select({ id: "r3", kind: "vertex" }));
		expect(selectSelectedEntity(s.getState())).toEqual({
			kind: "vertex",
			vertex: expect.objectContaining({ id: "r3", name: "Debut" }),
		});
	});

	it("is null for a vertex that is not loaded", () => {
		const s = store();
		s.dispatch(select({ id: "zz", kind: "vertex" }));
		expect(selectSelectedEntity(s.getState())).toBeNull();
	});

	it("reads an edge from this to that when its direction is -1", () => {
		// Stored from a1, the lower ID: Björk is a Member Of Debut Band
		const edge: Edge = {
			direction: -1,
			name: "Member Of",
			that_id: "a2",
			this_id: "a1",
		};
		const s = store([edge]);
		s.dispatch(select({ key: edgeKey(edge), kind: "edge" }));
		const entity = selectSelectedEntity(s.getState());
		expect(entity).toMatchObject({ edge, kind: "edge" });
		expect(entity?.kind === "edge" && [entity.from.id, entity.to.id]).toEqual([
			"a1",
			"a2",
		]);
	});

	it("reads an edge from that to this when its direction is 1", () => {
		// The same relation, stored from the other end
		const edge: Edge = {
			direction: 1,
			name: "Member Of",
			that_id: "a1",
			this_id: "a2",
		};
		const s = store([edge]);
		s.dispatch(select({ key: edgeKey(edge), kind: "edge" }));
		const entity = selectSelectedEntity(s.getState());
		expect(entity?.kind === "edge" && [entity.from.id, entity.to.id]).toEqual([
			"a1",
			"a2",
		]);
	});

	it("reads a passive role the other way: a1 is Written By a2 is read a2 first", () => {
		// Stored from the artist to what it wrote, as credits are
		const edge: Edge = {
			direction: -1,
			name: "Written By",
			that_id: "r3",
			this_id: "a1",
		};
		const s = store([edge]);
		s.dispatch(select({ key: edgeKey(edge), kind: "edge" }));
		const entity = selectSelectedEntity(s.getState());
		expect(entity?.kind === "edge" && [entity.from.id, entity.to.id]).toEqual([
			"r3",
			"a1",
		]);
	});

	it("reads a passive role stored from the other end the other way too", () => {
		const edge: Edge = {
			direction: 1,
			name: "Recorded At",
			that_id: "a1",
			this_id: "r3",
		};
		const s = store([edge]);
		s.dispatch(select({ key: edgeKey(edge), kind: "edge" }));
		const entity = selectSelectedEntity(s.getState());
		// Direction 1 reads that to this, which is a1 to r3, and a passive role flips it
		expect(entity?.kind === "edge" && [entity.from.id, entity.to.id]).toEqual([
			"r3",
			"a1",
		]);
	});

	it("reads an alias, which goes both ways, as it is stored", () => {
		const edge: Edge = {
			direction: 0,
			name: "Alias Of",
			that_id: "a2",
			this_id: "a1",
		};
		const s = store([edge]);
		s.dispatch(select({ key: edgeKey(edge), kind: "edge" }));
		const entity = selectSelectedEntity(s.getState());
		expect(entity?.kind === "edge" && [entity.from.id, entity.to.id]).toEqual([
			"a1",
			"a2",
		]);
	});

	it("is null for an edge that is not loaded, or whose vertex is not", () => {
		const s = store([
			{ direction: -1, name: "Producer", that_id: "a9", this_id: "a1" },
		]);
		s.dispatch(select({ key: "nope", kind: "edge" }));
		expect(selectSelectedEntity(s.getState())).toBeNull();
		s.dispatch(select({ key: "a1|a9|-1|Producer", kind: "edge" }));
		expect(selectSelectedEntity(s.getState())).toBeNull();
	});

	it("is the center once a new graph replaces the selection", () => {
		const s = store();
		s.dispatch(select({ id: "r3", kind: "vertex" }));
		s.dispatch(setLocality(locality([])));
		expect(selectSelectedEntity(s.getState())).toEqual({
			kind: "vertex",
			vertex: expect.objectContaining({ id: "a1" }),
		});
	});
});

describe("isPassiveRole", () => {
	it("is of a role of more than one word that ends in At, By or On", () => {
		for (const name of ["Written By", "Recorded At", "Mixed On", "Lyrics By"]) {
			expect(isPassiveRole(name), name).toBe(true);
		}
	});

	it("takes a hyphen for a break between words, and ignores case", () => {
		expect(isPassiveRole("Written-By")).toBe(true);
		expect(isPassiveRole("written by")).toBe(true);
	});

	it("is not of a single word, or one that ends in another", () => {
		for (const name of [
			"By",
			"On",
			"Producer",
			"Member Of",
			"Alias Of",
			"Guitar",
		]) {
			expect(isPassiveRole(name), name).toBe(false);
		}
		// Only the last word counts, and a word that merely ends in the letters is not it
		expect(isPassiveRole("By Request")).toBe(false);
		expect(isPassiveRole("Vocals Duet")).toBe(false);
	});

	it("leaves out the edges the loader makes, which are read in order already", () => {
		for (const name of ["Included On", "Released By", "Released On"]) {
			expect(isPassiveRole(name), name).toBe(false);
		}
	});
});
