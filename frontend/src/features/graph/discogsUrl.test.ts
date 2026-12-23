import { describe, expect, it } from "vitest";
import { discogsUrl } from "./discogsUrl";

describe("discogsUrl", () => {
	it("addresses an artist, master or release by its label and ID", () => {
		expect(discogsUrl({ eid: 7, label: "artist" })).toBe(
			"https://www.discogs.com/artist/7",
		);
		expect(discogsUrl({ eid: 8, label: "master" })).toBe(
			"https://www.discogs.com/master/8",
		);
		expect(discogsUrl({ eid: 9, label: "release" })).toBe(
			"https://www.discogs.com/release/9",
		);
	});

	it("calls a company a label, as Discogs does", () => {
		expect(discogsUrl({ eid: 3, label: "company" })).toBe(
			"https://www.discogs.com/label/3",
		);
	});

	it("sends a track to its release, which shares its ID", () => {
		expect(discogsUrl({ eid: 9, label: "track" })).toBe(
			"https://www.discogs.com/release/9",
		);
	});
});
