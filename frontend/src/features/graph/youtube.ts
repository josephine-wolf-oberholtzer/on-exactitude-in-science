/**
 * The ID of the video that a YouTube link is to, or ``null`` for a link that is
 * not to one. Watch links, short links, embed links and shorts have one.
 */
export const youtubeVideoId = (url: string): string | null => {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	const host = parsed.hostname.replace(/^(www\.|m\.)/, "");
	let id: string | null = null;
	if (host === "youtu.be") {
		id = parsed.pathname.split("/")[1] ?? null;
	} else if (host === "youtube.com" || host === "youtube-nocookie.com") {
		const [first, second] = parsed.pathname.split("/").filter(Boolean);
		if (first === "watch") {
			id = parsed.searchParams.get("v");
		} else if (first === "embed" || first === "shorts" || first === "v") {
			id = second ?? null;
		}
	}
	return id && /^[\w-]+$/.test(id) ? id : null;
};

/** The address to embed a video from, or ``null`` for a link that is not to one */
export const youtubeEmbedUrl = (
	url: string,
	autoplay = false,
): string | null => {
	const id = youtubeVideoId(url);
	if (id === null) {
		return null;
	}
	return `https://www.youtube-nocookie.com/embed/${id}${autoplay ? "?autoplay=1" : ""}`;
};
