/**
 * The route that shows an entity. A track shares its release's ID, so it is
 * addressed through its release and its index.
 */
export const entityPath = (entity: {
	id: number;
	index?: number | null;
	label: string;
}): string =>
	entity.label === "track"
		? `/release/${entity.id}/track/${entity.index}`
		: `/${entity.label}/${entity.id}`;
