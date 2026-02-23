/**
 * Filters live in the URL's query string, as repeated keys
 * (``?genres=Jazz&genres=Rock``), which is also how the API wants them. Years
 * are the exception: a single ``START:END`` range, either end optional. The
 * route loaders read them from there, so changing the URL is all it takes to
 * refetch the graph.
 */
export const FILTER_CATEGORIES = [
	"countries",
	"formats",
	"genres",
	"labels",
	"roles",
	"styles",
] as const;

export type FilterCategory = (typeof FILTER_CATEGORIES)[number];
export type Filters = Record<FilterCategory, string[]>;

/**
 * Formats and styles can be matched by any (``or``) or all (``and``) of the
 * values selected. ``or`` is the default, and is left out of the URL.
 */
export const OP_CATEGORIES = ["formats", "styles"] as const;

export type OpCategory = (typeof OP_CATEGORIES)[number];
export type BooleanOp = "and" | "or";
export type FilterOps = Record<OpCategory, BooleanOp>;

const opKey = (category: OpCategory) => `${category}_op`;

/** Read how each category's values are matched from a query string. */
export const parseOps = (searchParams: URLSearchParams): FilterOps => {
	const ops = {} as FilterOps;
	for (const category of OP_CATEGORIES) {
		ops[category] = searchParams.get(opKey(category)) === "and" ? "and" : "or";
	}
	return ops;
};

/** The query string with a category's operator set, or removed for ``or``. */
export const setOp = (
	searchParams: URLSearchParams,
	category: OpCategory,
	op: BooleanOp,
): URLSearchParams => {
	const next = new URLSearchParams(searchParams);
	if (op === "and") {
		next.set(opKey(category), op);
	} else {
		next.delete(opKey(category));
	}
	// The new match has its own pages
	next.delete("page");
	return next;
};

/**
 * Whether to leave out releases and tracks that are not main releases. It is
 * on by default, and only off is in the URL: ``main_releases_only=false``.
 */
export const parseMainReleasesOnly = (searchParams: URLSearchParams): boolean =>
	searchParams.get("main_releases_only") !== "false";

/** The query string with main releases only turned on, or off. */
export const setMainReleasesOnly = (
	searchParams: URLSearchParams,
	only: boolean,
): URLSearchParams => {
	const next = new URLSearchParams(searchParams);
	if (only) {
		next.delete("main_releases_only");
	} else {
		next.set("main_releases_only", "false");
	}
	// The new match has its own pages
	next.delete("page");
	return next;
};

/**
 * How much of the graph to load, which the API takes as limits: the most
 * vertices in all, the most neighbors of the center vertex on a page, and the
 * most neighbors of every other vertex. Each has a range the API accepts, and
 * a default it uses, which is left out of the URL.
 */
export const LIMITS = {
	center_limit: { default: 50, max: 250, min: 5 },
	neighbor_limit: { default: 10, max: 50, min: 5 },
	total_limit: { default: 500, max: 1000, min: 5 },
} as const;

export type LimitName = keyof typeof LIMITS;
export type Limits = Record<LimitName, number>;

const LIMIT_NAMES = Object.keys(LIMITS) as LimitName[];

/**
 * Read a limit from a query string: its default if it is absent, not a whole
 * number, or out of range.
 */
export const parseLimit = (
	searchParams: URLSearchParams,
	name: LimitName,
): number => {
	const { default: fallback, max, min } = LIMITS[name];
	const text = searchParams.get(name);
	const value = Number(text);
	return text && Number.isInteger(value) && value >= min && value <= max
		? value
		: fallback;
};

/**
 * The limits, with none more than the one it is part of: the center's no more
 * than the total's, and then the neighbors' no more than the center's. The API
 * does the same, so these are what it uses.
 */
export const clampLimits = (limits: Limits): Limits => {
	const center_limit = Math.min(limits.center_limit, limits.total_limit);
	return {
		...limits,
		center_limit,
		neighbor_limit: Math.min(limits.neighbor_limit, center_limit),
	};
};

/** Read all the limits from a query string, clamped. */
export const parseLimits = (searchParams: URLSearchParams): Limits => {
	const limits = {} as Limits;
	for (const name of LIMIT_NAMES) limits[name] = parseLimit(searchParams, name);
	return clampLimits(limits);
};

/**
 * The query string with a limit set, and the others clamped to it, if they are
 * more. A limit that is its default is removed, and so are the pages, which
 * are of a different size.
 */
export const setLimit = (
	searchParams: URLSearchParams,
	name: LimitName,
	value: number,
): URLSearchParams => {
	const limits = clampLimits({ ...parseLimits(searchParams), [name]: value });
	const next = new URLSearchParams(searchParams);
	for (const each of LIMIT_NAMES) {
		if (limits[each] === LIMITS[each].default) {
			next.delete(each);
		} else {
			next.set(each, String(limits[each]));
		}
	}
	next.delete("page");
	return next;
};

/**
 * Read the filters from a query string, sorted and de-duplicated so that the
 * same selection always makes the same request.
 */
export const parseFilters = (searchParams: URLSearchParams): Filters => {
	const filters = {} as Filters;
	for (const category of FILTER_CATEGORIES) {
		filters[category] = [...new Set(searchParams.getAll(category))].sort();
	}
	return filters;
};

/**
 * The year range from a query string, as ``START:END``, or ``undefined`` if
 * it is absent or malformed.
 */
export const parseYears = (
	searchParams: URLSearchParams,
): string | undefined => {
	const years = searchParams.get("years");
	const match = years ? /^(\d{0,4}):(\d{0,4})$/.exec(years) : null;
	return match && (match[1] || match[2]) ? (years ?? undefined) : undefined;
};

/**
 * Split a ``START:END`` range into its two ends, either of which may be empty.
 */
export const splitYears = (years: string | undefined): [string, string] => {
	const [start = "", end = ""] = years?.split(":") ?? [];
	return [start, end];
};

/**
 * The query string, with its leading ``?``, for just the filters and limits:
 * what to carry along when navigating to another entity. Empty if there are
 * none.
 */
export const filtersSearch = (searchParams: URLSearchParams): string => {
	const filters = parseFilters(searchParams);
	const carried = new URLSearchParams();
	for (const category of FILTER_CATEGORIES) {
		for (const value of filters[category]) carried.append(category, value);
	}
	const ops = parseOps(searchParams);
	for (const category of OP_CATEGORIES) {
		if (ops[category] === "and") carried.set(opKey(category), "and");
	}
	if (!parseMainReleasesOnly(searchParams)) {
		carried.set("main_releases_only", "false");
	}
	const years = parseYears(searchParams);
	if (years) carried.set("years", years);
	const limits = parseLimits(searchParams);
	for (const name of LIMIT_NAMES) {
		if (limits[name] !== LIMITS[name].default) {
			carried.set(name, String(limits[name]));
		}
	}
	const search = carried.toString();
	return search ? `?${search}` : "";
};

const withValues = (
	searchParams: URLSearchParams,
	category: FilterCategory,
	values: Iterable<string>,
): URLSearchParams => {
	const next = new URLSearchParams(searchParams);
	next.delete(category);
	for (const value of [...values].sort()) next.append(category, value);
	// The new selection has its own pages
	next.delete("page");
	return next;
};

/**
 * The query string with a value added to a category, or removed if present.
 */
export const toggleFilter = (
	searchParams: URLSearchParams,
	category: FilterCategory,
	value: string,
): URLSearchParams => {
	const values = new Set(searchParams.getAll(category));
	if (!values.delete(value)) values.add(value);
	return withValues(searchParams, category, values);
};

/**
 * The query string with a category emptied.
 */
export const clearFilter = (
	searchParams: URLSearchParams,
	category: FilterCategory,
): URLSearchParams => withValues(searchParams, category, []);

/**
 * The query string with the year range set, or removed if both ends are
 * missing. Ends given in the wrong order are swapped.
 */
export const setYears = (
	searchParams: URLSearchParams,
	start?: number,
	end?: number,
): URLSearchParams => {
	const next = new URLSearchParams(searchParams);
	next.delete("years");
	next.delete("page");
	if (start !== undefined && end !== undefined && start > end) {
		[start, end] = [end, start];
	}
	if (start !== undefined || end !== undefined) {
		next.set("years", `${start ?? ""}:${end ?? ""}`);
	}
	return next;
};
