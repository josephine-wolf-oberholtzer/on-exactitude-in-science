import { describe, expect, it } from "vitest";
import { youtubeEmbedUrl, youtubeVideoId } from "./youtube";

describe("youtubeVideoId", () => {
	it.each([
		["https://www.youtube.com/watch?v=go6-MliYCAs", "go6-MliYCAs"],
		["https://youtube.com/watch?v=abc_123&t=5s", "abc_123"],
		["https://m.youtube.com/watch?v=abc", "abc"],
		["https://youtu.be/go6-MliYCAs?t=3", "go6-MliYCAs"],
		["https://www.youtube.com/embed/xyz", "xyz"],
		["https://www.youtube.com/shorts/xyz", "xyz"],
	])("finds the video in %s", (url, id) => {
		expect(youtubeVideoId(url)).toBe(id);
	});

	it.each([
		"not a link",
		"https://example.com/watch?v=abc",
		"https://www.youtube.com/playlist?list=abc",
		"https://www.youtube.com/watch",
		"https://youtu.be/",
		"https://www.youtube.com/watch?v=a b",
	])("finds none in %s", (url) => {
		expect(youtubeVideoId(url)).toBeNull();
	});
});

describe("youtubeEmbedUrl", () => {
	it("embeds from the privacy-enhanced address, and can autoplay", () => {
		expect(youtubeEmbedUrl("https://youtu.be/abc")).toBe(
			"https://www.youtube-nocookie.com/embed/abc",
		);
		expect(youtubeEmbedUrl("https://youtu.be/abc", true)).toBe(
			"https://www.youtube-nocookie.com/embed/abc?autoplay=1",
		);
		expect(youtubeEmbedUrl("https://example.com/abc")).toBeNull();
	});
});
