import { useEffect } from "react";

export const SITE_TITLE = "On Exactitude in Science";

/**
 * Put a title in front of the site's in the browser's tab, for as long as the
 * caller is mounted. With none, the tab keeps the title it has.
 */
export const useDocumentTitle = (title: string | undefined): void => {
	useEffect(() => {
		if (!title) {
			return;
		}
		const previous = document.title;
		document.title = `${title} · ${SITE_TITLE}`;
		return () => {
			document.title = previous;
		};
	}, [title]);
};
