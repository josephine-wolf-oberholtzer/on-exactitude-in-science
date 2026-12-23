import { describe, expect, it } from "vitest";
import {
	clampLimits,
	filtersSearch,
	parseLimit,
	parseLimits,
	parseMainReleasesOnly,
	parseOps,
	setLimit,
	setMainReleasesOnly,
	setOp,
} from "./filters";

const params = (search: string) => new URLSearchParams(search);

describe("operators", () => {
	it("are or, unless the URL says and", () => {
		expect(parseOps(params(""))).toEqual({ formats: "or", styles: "or" });
		expect(parseOps(params("formats_op=and&styles_op=or"))).toEqual({
			formats: "and",
			styles: "or",
		});
		expect(parseOps(params("styles_op=xor"))).toEqual({
			formats: "or",
			styles: "or",
		});
	});

	it("are set in the URL for and, and removed for or, with the page", () => {
		const and = setOp(params("page=3&genres=Rock"), "styles", "and");
		expect(and.toString()).toBe("genres=Rock&styles_op=and");
		expect(setOp(and, "styles", "or").toString()).toBe("genres=Rock");
	});

	it("are carried along with the filters, when and", () => {
		expect(filtersSearch(params("formats_op=and&styles_op=or&page=2"))).toBe(
			"?formats_op=and",
		);
		expect(filtersSearch(params("styles_op=or"))).toBe("");
	});
});

describe("main releases only", () => {
	it("is on, unless the URL says false", () => {
		expect(parseMainReleasesOnly(params(""))).toBe(true);
		expect(parseMainReleasesOnly(params("main_releases_only=true"))).toBe(true);
		expect(parseMainReleasesOnly(params("main_releases_only=nope"))).toBe(true);
		expect(parseMainReleasesOnly(params("main_releases_only=false"))).toBe(
			false,
		);
	});

	it("is in the URL when off, and not when on, with the page dropped", () => {
		const off = setMainReleasesOnly(params("page=2&genres=Rock"), false);
		expect(off.toString()).toBe("genres=Rock&main_releases_only=false");
		expect(setMainReleasesOnly(off, true).toString()).toBe("genres=Rock");
	});

	it("is carried along when off", () => {
		expect(filtersSearch(params("main_releases_only=false&page=2"))).toBe(
			"?main_releases_only=false",
		);
		expect(filtersSearch(params("main_releases_only=true"))).toBe("");
	});
});

describe("limits", () => {
	it("are the API's defaults, unless the URL has one in range", () => {
		expect(parseLimits(params(""))).toEqual({
			center_limit: 50,
			neighbor_limit: 10,
			total_limit: 500,
		});
		expect(
			parseLimits(params("center_limit=5&neighbor_limit=5&total_limit=1000")),
		).toEqual({ center_limit: 5, neighbor_limit: 5, total_limit: 1000 });
		for (const bad of ["4", "251", "1.5", "many", ""]) {
			expect(parseLimit(params(`center_limit=${bad}`), "center_limit")).toBe(
				50,
			);
		}
		expect(parseLimit(params("neighbor_limit=51"), "neighbor_limit")).toBe(10);
		expect(parseLimit(params("total_limit=1001"), "total_limit")).toBe(500);
	});

	it("are in the URL unless they are the default, with the page dropped", () => {
		const set = setLimit(params("page=3&genres=Rock"), "center_limit", 100);
		expect(set.toString()).toBe("genres=Rock&center_limit=100");
		expect(setLimit(set, "center_limit", 50).toString()).toBe("genres=Rock");
	});

	it("are clamped: the center's to the total's, and the neighbors' to the center's", () => {
		expect(
			clampLimits({ center_limit: 100, neighbor_limit: 40, total_limit: 30 }),
		).toEqual({ center_limit: 30, neighbor_limit: 30, total_limit: 30 });
		expect(
			clampLimits({ center_limit: 20, neighbor_limit: 40, total_limit: 500 }),
		).toEqual({ center_limit: 20, neighbor_limit: 20, total_limit: 500 });
		const limits = { center_limit: 20, neighbor_limit: 10, total_limit: 500 };
		expect(clampLimits(limits)).toEqual(limits);
		// Read from the URL that way too
		expect(parseLimits(params("total_limit=30&neighbor_limit=40"))).toEqual({
			center_limit: 30,
			neighbor_limit: 30,
			total_limit: 30,
		});
	});

	it("are set with the others clamped to them, which are changed in the URL too", () => {
		const lowered = setLimit(
			params("center_limit=100&neighbor_limit=40&page=2"),
			"total_limit",
			30,
		);
		expect(lowered.toString()).toBe(
			"center_limit=30&neighbor_limit=30&total_limit=30",
		);
		// The neighbors' limit is the default, so it is left out
		expect(
			setLimit(params("center_limit=100"), "center_limit", 8).toString(),
		).toBe("center_limit=8&neighbor_limit=8");
		expect(
			setLimit(params("center_limit=20"), "neighbor_limit", 30).toString(),
		).toBe("center_limit=20&neighbor_limit=20");
	});

	it("are carried along with the filters", () => {
		expect(
			filtersSearch(params("total_limit=200&neighbor_limit=10&page=2")),
		).toBe("?total_limit=200");
		expect(filtersSearch(params("center_limit=3"))).toBe("");
	});
});
