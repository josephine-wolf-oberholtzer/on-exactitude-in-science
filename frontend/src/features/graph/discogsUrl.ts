/**
 * The address of a vertex's page on Discogs. A company is a label there, and a
 * track has no page of its own, only its release's.
 */
export const discogsUrl = (vertex: { eid: number; label: string }): string => {
	const kind =
		vertex.label === "company"
			? "label"
			: vertex.label === "track"
				? "release"
				: vertex.label;
	return `https://www.discogs.com/${kind}/${vertex.eid}`;
};
