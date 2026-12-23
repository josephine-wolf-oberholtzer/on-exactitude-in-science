/**
 * Describe a failed request, preferring the backend's explanation (FastAPI's
 * ``{"detail": "..."}``).
 */
export const describeError = (error: unknown, fallback: string): string => {
	const data = (error as { data?: { detail?: unknown } } | null)?.data;
	return typeof data?.detail === "string" ? data.detail : fallback;
};
