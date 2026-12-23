import enum
import math
import random
from collections.abc import Sequence
from typing import Any

from sqlalchemy import (
    BinaryExpression,
    ColumnElement,
    and_,
    func,
    or_,
    select,
    text,
    true,
)
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .constants import Direction, VertexLabel
from .ids import JUNK_VERTEX_IDS, make_vertex_id
from .models import SEARCHABLE_PREDICATE, Edge, Vertex, VideoDict
from .profiling import explain_analyze, profiled

MINIMUM_NAME_LENGTH = 3
# Names must be at least this similar (0 to 1) to a search to match it
SIMILARITY_THRESHOLD = 0.4
# Memory for the bitmap of matches in a search. Any less and a common name's
# bitmap becomes lossy, and every row on its pages has to be rechecked.
SEARCH_WORK_MEM = "64MB"
# How many of the center vertex's neighbors a locality has on each page, at most
CENTER_LIMIT = 50
# How many neighbors each vertex has in a locality, at most, before the total's
# limit scales it down
NEIGHBOR_LIMIT = 10


def center_page_size(center_limit: int, total_limit: int) -> int:
    """
    How many of the center vertex's neighbors are on a page of a locality. The
    center vertex takes one slot of the total.
    """
    return min(center_limit, total_limit - 1)


class BooleanOp(enum.StrEnum):
    AND = "and"
    OR = "or"


@profiled(lambda result: len(result[0]))
async def get_locality(
    *,
    session: AsyncSession,
    center_eid: int,
    center_index: int = 0,
    center_label: VertexLabel,
    countries: set[str] | None = None,
    formats: set[str] | None = None,
    formats_op: BooleanOp = BooleanOp.OR,
    genres: set[str] | None = None,
    labels: set[VertexLabel] | None = None,
    center_limit: int = CENTER_LIMIT,
    neighbor_limit: int = NEIGHBOR_LIMIT,
    total_limit: int = 500,
    main_releases_only: bool = True,
    offset: int = 0,
    roles: set[str] | None = None,
    styles: set[str] | None = None,
    styles_op: BooleanOp = BooleanOp.OR,
    years: tuple[int | None, int | None] = (None, None),
) -> tuple[
    list[Vertex],
    list[Edge],
    dict[str, int],
    dict[str, int],
    dict[str, int],
    dict[str, list[VideoDict]],
    dict[str, str],
    dict[str, str],
    dict[str, int],
    int,
]:
    # Postgres overestimates what these queries cost, by orders of magnitude, so
    # it compiles each of them with JIT, which costs far more than they do. For
    # this transaction only.
    await session.execute(select(func.set_config("jit", "off", True)))
    center_vertex = await get_vertex(
        session=session, eid=center_eid, label=center_label, index=center_index
    )
    if center_vertex is None or center_vertex.id in JUNK_VERTEX_IDS:
        raise RuntimeError
    # vertex ID -> number of hops from the center vertex
    center_neighbors, center_neighbor_count = await _get_locality_center_neighbors(
        center_vertex=center_vertex,
        countries=countries,
        formats=formats,
        formats_op=formats_op,
        genres=genres,
        labels=labels,
        limit=center_page_size(center_limit, total_limit),
        main_releases_only=main_releases_only,
        offset=offset,
        roles=roles,
        session=session,
        styles=styles,
        styles_op=styles_op,
        years=years,
    )
    vertices: list[Vertex] = [center_vertex, *center_neighbors]
    initial_vertex_ids: set[str] = {vertex.id for vertex in center_neighbors}
    distances: dict[str, int] = {
        center_vertex.id: 0,
        **{vertex.id: 1 for vertex in center_neighbors},
    }
    distance = 2
    while initial_vertex_ids and len(vertices) < total_limit:
        neighbors = await _get_locality_neighbors(
            countries=countries,
            excluded_vertex_ids={vertex.id for vertex in vertices},
            formats=formats,
            formats_op=formats_op,
            genres=genres,
            initial_vertex_ids=initial_vertex_ids,
            labels=labels,
            limit=neighbor_limit,
            main_releases_only=main_releases_only,
            roles=roles,
            session=session,
            styles=styles,
            styles_op=styles_op,
            years=years,
        )
        # a vertex may neighbor several initial vertices; keep one copy of each
        new_vertices = list({that.id: that for _, that in neighbors}.values())
        if not new_vertices:
            break
        vertices.extend(new_vertices)
        distances.update({vertex.id: distance for vertex in new_vertices})
        initial_vertex_ids = {vertex.id for vertex in new_vertices}
        distance += 1

        # scale down neighbor querying progressively
        vertex_count, new_vertex_count = len(vertices), len(new_vertices)
        remaining_vertex_count = total_limit - vertex_count
        neighbor_limit = min(
            neighbor_limit,
            math.ceil(remaining_vertex_count / new_vertex_count),
        )

    vertices = vertices[:total_limit]
    distances = {vertex.id: distances[vertex.id] for vertex in vertices}
    edges = await _get_locality_edges(
        roles=roles,
        session=session,
        vertex_ids={vertex.id for vertex in vertices},
    )
    child_counts = await _get_locality_child_counts(
        session=session,
        vertex_ids={vertex.id for vertex in vertices},
    )
    edge_counts = await _get_locality_center_edge_counts(
        session=session,
        vertex_ids={center_vertex.id},
    )
    vertex_edge_counts = await _get_locality_edge_counts(
        session=session,
        vertex_ids={vertex.id for vertex in vertices},
    )
    videos = await _get_locality_videos(
        session=session,
        master_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.MASTER
        },
        release_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.RELEASE
        },
    )
    titles = await _get_release_titles(
        session=session,
        track_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.TRACK
        },
    )
    artists = await _get_release_artists(
        session=session,
        master_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.MASTER
        },
        release_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.RELEASE
        },
        track_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.TRACK
        },
    )
    return (
        vertices,
        edges,
        child_counts,
        edge_counts.get(center_vertex.id, {}),
        distances,
        videos,
        titles,
        artists,
        vertex_edge_counts,
        center_neighbor_count,
    )


@profiled(lambda result: len(result[0]))
async def _get_locality_center_neighbors(
    *,
    center_vertex: Vertex,
    countries: set[str] | None = None,
    formats: set[str] | None = None,
    formats_op: BooleanOp = BooleanOp.OR,
    genres: set[str] | None = None,
    labels: set[VertexLabel] | None = None,
    limit: int,
    main_releases_only: bool = True,
    offset: int = 0,
    roles: set[str] | None = None,
    session: AsyncSession,
    styles: set[str] | None = None,
    styles_op: BooleanOp = BooleanOp.OR,
    years: tuple[int | None, int | None] = (None, None),
) -> tuple[list[Vertex], int]:
    """
    Get one page of the center vertex's neighbors, and the total number of
    neighbors that match the filters, regardless of paging.
    """
    other_vertex = aliased(Vertex, name="other_vertex")
    # Filtering the edges by name in the same query as finding them makes name an
    # index condition on the primary key, whose third column it skips, and the
    # planner prices that as a skip scan over every vertex that any vertex has an
    # edge to: more than a sequential scan of all the edges, which it then does.
    # Reading the center's edges first, whatever their names, is a single range
    # of the primary key, and the center's edges are read for their counts anyway.
    edges: Any = Edge
    if roles:
        edges = (
            select(Edge.that_id, Edge.name)
            .where(Edge.this_id == center_vertex.id)
            .cte("center_edges")
            .prefix_with("MATERIALIZED")
        )
    that_id = edges.c.that_id if roles else Edge.that_id
    neighbor_ids = (
        select(other_vertex.id)
        .select_from(edges)
        .join(other_vertex, other_vertex.id == that_id)
        .where(
            *([] if roles else [Edge.this_id == center_vertex.id]),
            other_vertex.id != center_vertex.id,
            *_get_neighbor_filters(
                countries=countries,
                formats=formats,
                formats_op=formats_op,
                genres=genres,
                labels=labels,
                main_releases_only=main_releases_only,
                other_vertex=other_vertex,
                role_column=edges.c.name if roles else None,
                roles=roles,
                styles=styles,
                styles_op=styles_op,
                years=years,
            ),
        )
        .distinct()
    )
    count = select(func.count()).select_from(neighbor_ids.subquery())
    await explain_analyze(session, count, "center neighbor count")
    total = await session.scalar(count)
    page = (
        select(Vertex)
        .where(
            Vertex.id.in_(
                neighbor_ids.order_by(other_vertex.id).limit(limit).offset(offset)
            )
        )
        .order_by(Vertex.id)
    )
    await explain_analyze(session, page, "center neighbor page")
    return list((await session.scalars(page)).all()), total or 0


@profiled(len)
async def _get_locality_child_counts(
    *,
    session: AsyncSession,
    vertex_ids: set[str],
) -> dict[str, int]:
    """
    Count the children of each vertex: the edges that point up at it.
    """
    query = (
        select(Edge.this_id, func.count())
        .where(
            Edge.this_id.in_(vertex_ids),
            Edge.name.in_(
                ["Included On", "Member Of", "Subsidiary Of", "Subrelease Of"]
            ),
            Edge.direction == int(Direction.THAT_TO_THIS),
            Edge.that_id.not_in(JUNK_VERTEX_IDS),
        )
        .group_by(Edge.this_id)
    )
    await explain_analyze(session, query, "child counts")
    counts = {vertex_id: count for vertex_id, count in (await session.execute(query))}
    # A vertex without children has a count of zero, not none
    return {vertex_id: counts.get(vertex_id, 0) for vertex_id in vertex_ids}


@profiled(len)
async def _get_locality_edge_counts(
    *,
    session: AsyncSession,
    vertex_ids: set[str],
) -> dict[str, int]:
    """
    Count the edges of each vertex: all those stored from it.
    """
    query = (
        select(Edge.this_id, func.count())
        .where(Edge.this_id.in_(vertex_ids))
        .group_by(Edge.this_id)
    )
    await explain_analyze(session, query, "vertex edge counts")
    counts = {vertex_id: count for vertex_id, count in (await session.execute(query))}
    # A vertex without edges has a count of zero, not none
    return {vertex_id: counts.get(vertex_id, 0) for vertex_id in vertex_ids}


@profiled(lambda result: sum(len(v) for v in result.values()))
async def _get_locality_center_edge_counts(
    *,
    session: AsyncSession,
    vertex_ids: set[str],
) -> dict[str, dict[str, int]]:
    query = (
        select(Edge.this_id, Edge.name, func.count())
        .where(Edge.this_id.in_(vertex_ids), Edge.that_id.not_in(JUNK_VERTEX_IDS))
        .group_by(Edge.this_id, Edge.name)
    )
    await explain_analyze(session, query, "edge counts")
    counts: dict[str, dict[str, int]] = {}
    for vertex_id, name, count in await session.execute(query):
        counts.setdefault(vertex_id, {})[name] = count
    return counts


@profiled(len)
async def _get_locality_edges(
    *,
    roles: set[str] | None = None,
    session: AsyncSession,
    vertex_ids: set[str],
) -> list[Edge]:
    """
    Get the edges among the given vertices.

    Every edge is stored once from each end. Keep the one from the end with the
    lower ID, so that each edge comes back once. None of the vertices is a junk
    vertex, so none of the edges is to one.
    """
    query = select(Edge).where(
        Edge.this_id.in_(vertex_ids),
        Edge.that_id.in_(vertex_ids),
        Edge.this_id <= Edge.that_id,
    )
    if roles:
        query = query.where(Edge.name.in_(roles))
    await explain_analyze(session, query, "edges")
    return list((await session.scalars(query)).all())


@profiled(len)
async def _get_locality_neighbors(
    *,
    countries: set[str] | None = None,
    excluded_vertex_ids: set[str],
    formats: set[str] | None = None,
    formats_op: BooleanOp = BooleanOp.OR,
    genres: set[str] | None = None,
    initial_vertex_ids: set[str],
    labels: set[VertexLabel] | None = None,
    limit: int = 10,
    main_releases_only: bool = True,
    offset: int = 0,
    roles: set[str] | None = None,
    session: AsyncSession,
    styles: set[str] | None = None,
    styles_op: BooleanOp = BooleanOp.OR,
    years: tuple[int | None, int | None] = (None, None),
) -> Sequence[tuple[Vertex, Vertex]]:
    this_vertex = aliased(Vertex, name="this_vertex")
    other_vertex = aliased(Vertex, name="other_vertex")
    # neighbors of a single this_vertex, correlated to the enclosing query
    # A vertex may be joined to by several edges (a name or direction each), so
    # keep one row per vertex. The edges primary key leads with the far end's
    # ID, so ordering by it lets Postgres read each vertex's edges in index
    # order and stop at the limit, rather than finding and sorting every
    # neighbor first.
    inner = (
        select(other_vertex)
        .ext(distinct_on(other_vertex.id))
        .select_from(Edge)
        .join(other_vertex, other_vertex.id == Edge.that_id)
        .where(Edge.this_id == this_vertex.id)
        .where(other_vertex.id.not_in(excluded_vertex_ids))
        .correlate(this_vertex)
        .order_by(other_vertex.id)
        .limit(limit)
        .offset(offset)
    )
    inner = inner.where(
        *_get_neighbor_filters(
            countries=countries,
            formats=formats,
            formats_op=formats_op,
            genres=genres,
            labels=labels,
            main_releases_only=main_releases_only,
            other_vertex=other_vertex,
            roles=roles,
            styles=styles,
            styles_op=styles_op,
            years=years,
        )
    )
    neighbors = inner.lateral("neighbors")
    that_vertex = aliased(Vertex, neighbors, name="that_vertex")
    query = (
        select(this_vertex, that_vertex)
        .select_from(this_vertex)
        .join(neighbors, true())
        .where(this_vertex.id.in_(initial_vertex_ids))
        .order_by(this_vertex.id, that_vertex.id)
    )
    await explain_analyze(session, query, "neighbors")
    return (await session.execute(query)).all()


@profiled(len)
async def _get_release_artists(
    *,
    session: AsyncSession,
    master_vertex_ids: set[str],
    release_vertex_ids: set[str],
    track_vertex_ids: set[str],
) -> dict[str, str]:
    """
    Get a summary of the artists of each vertex, by vertex ID: their names in
    order of vertex ID, joined by commas.

    A release has the artists it is "Released By", or "Various" if it has none. A
    master has those of its main release, and is left out if it has none or is a
    junk vertex. A track has its own, as when it is on a compilation of tracks by
    different artists, or else those of the release it is "Included On".
    """
    summaries: dict[str, str] = {}

    async def get_artist_names(vertex_ids: set[str]) -> dict[str, list[str]]:
        """The names of the artists of each of the vertices that have any"""
        artist_names: dict[str, list[str]] = {}
        if not vertex_ids:
            return artist_names
        artist = aliased(Vertex, name="artist")
        query = (
            select(Edge.this_id, artist.name)
            .join(artist, artist.id == Edge.that_id)
            .where(
                Edge.this_id.in_(vertex_ids),
                Edge.name == "Released By",
                Edge.direction == int(Direction.THIS_TO_THAT),
            )
            .order_by(Edge.this_id, artist.eid, artist.id)
        )
        await explain_analyze(session, query, "release artists")
        for vertex_id, artist_name in await session.execute(query):
            artist_names.setdefault(vertex_id, []).append(artist_name)
        return artist_names

    # Tracks that have their own artists, and for the rest, their releases
    own_track_artist_names = await get_artist_names(track_vertex_ids)
    track_release_ids: dict[str, str] = {}
    inheriting_track_ids = track_vertex_ids - set(own_track_artist_names)
    if inheriting_track_ids:
        query = select(Edge.this_id, Edge.that_id).where(
            Edge.this_id.in_(inheriting_track_ids),
            Edge.name == "Included On",
            Edge.direction == int(Direction.THIS_TO_THAT),
        )
        await explain_analyze(session, query, "track releases")
        track_release_ids = dict((await session.execute(query)).all())
    # Masters, and their main releases: the subrelease that is primary, the first
    # by entity ID if more than one is
    master_vertex_ids = master_vertex_ids - set(JUNK_VERTEX_IDS)
    main_release_ids: dict[str, str] = {}
    if master_vertex_ids:
        subrelease = aliased(Vertex, name="subrelease")
        query = (
            select(Edge.this_id, subrelease.id)
            .join(subrelease, subrelease.id == Edge.that_id)
            .where(
                Edge.this_id.in_(master_vertex_ids),
                Edge.name == "Subrelease Of",
                Edge.direction == int(Direction.THAT_TO_THIS),
                subrelease.primacy.is_(True),
            )
            .order_by(Edge.this_id, subrelease.eid, subrelease.id)
        )
        await explain_analyze(session, query, "main releases")
        for master_id, main_release_id in await session.execute(query):
            main_release_ids.setdefault(master_id, main_release_id)
    # Every release whose artists are wanted is read at once
    release_artist_names = await get_artist_names(
        release_vertex_ids
        | set(track_release_ids.values())
        | set(main_release_ids.values())
    )

    def summarize(artists_of_release_id: str) -> str:
        # A release with no artists is by various ones
        names = release_artist_names.get(artists_of_release_id, [])
        return ", ".join(names) or "Various"

    for release_id in release_vertex_ids:
        summaries[release_id] = summarize(release_id)
    for master_id, main_release_id in main_release_ids.items():
        summaries[master_id] = summarize(main_release_id)
    for track_id, track_artist_names in own_track_artist_names.items():
        summaries[track_id] = ", ".join(track_artist_names)
    for track_id, track_release_id in track_release_ids.items():
        summaries[track_id] = summarize(track_release_id)
    return summaries


@profiled(len)
async def _get_release_titles(
    *,
    session: AsyncSession,
    track_vertex_ids: set[str],
) -> dict[str, str]:
    """
    Get the title of the release that each track is on, by the track's vertex ID.

    A track is stored as pointing at its one release by an "Included On" edge.
    """
    release = aliased(Vertex, name="release")
    query = (
        select(Edge.this_id, release.name)
        .join(release, release.id == Edge.that_id)
        .where(
            Edge.this_id.in_(track_vertex_ids),
            Edge.name == "Included On",
            Edge.direction == int(Direction.THIS_TO_THAT),
        )
    )
    await explain_analyze(session, query, "release titles")
    return dict((await session.execute(query)).all())


@profiled(len)
async def _get_locality_videos(
    *,
    session: AsyncSession,
    master_vertex_ids: set[str],
    release_vertex_ids: set[str],
) -> dict[str, list[VideoDict]]:
    """
    Get the videos of the vertices that have a master or are one, by vertex ID.

    A release has the videos of every release that is a subrelease of the same
    master, its own included, and a master has those of all its subreleases. Each
    list is ordered by the entity ID of the release a video came from, and has a
    video only once by URL, as several releases share them. A vertex that has
    none is left out.

    A junk vertex, such as the master that stands for having none, shares nothing,
    as its subreleases have nothing to do with each other: it has no videos, and
    gives its releases none.
    """
    videos: dict[str, list[VideoDict]] = {}
    master_vertex_ids = master_vertex_ids - set(JUNK_VERTEX_IDS)
    # Releases joined via "Subrelease Of" against their masters. A release is
    # stored as pointing at its master, and the master as pointing back, so each
    # is read from its own end.
    release_masters: dict[str, set[str]] = {}
    if release_vertex_ids:
        query = select(Edge.this_id, Edge.that_id).where(
            Edge.this_id.in_(release_vertex_ids),
            Edge.name == "Subrelease Of",
            Edge.direction == int(Direction.THIS_TO_THAT),
            Edge.that_id.not_in(JUNK_VERTEX_IDS),
        )
        await explain_analyze(session, query, "release masters")
        for release_id, master_id in await session.execute(query):
            release_masters.setdefault(release_id, set()).add(master_id)
    # Masters joined via "Subrelease Of" against their subreleases, only the ones
    # with videos. Each master is read once, however many of its releases are
    # here, as its videos are the same for all of them.
    master_ids = master_vertex_ids.union(*release_masters.values())
    master_videos: dict[str, list[VideoDict]] = {}
    if master_ids:
        subrelease = aliased(Vertex, name="subrelease")
        videos_query = (
            select(Edge.this_id, subrelease.videos)
            .join(subrelease, subrelease.id == Edge.that_id)
            .where(
                Edge.this_id.in_(master_ids),
                Edge.name == "Subrelease Of",
                Edge.direction == int(Direction.THAT_TO_THIS),
                # Has at least one video, which is an object: not null, not empty,
                # and not anything that is not a list
                subrelease.videos.contains([{}]),
            )
            .order_by(Edge.this_id, subrelease.eid, subrelease.id)
        )
        await explain_analyze(session, videos_query, "subrelease videos")
        for master_id, subrelease_videos in await session.execute(videos_query):
            master_videos.setdefault(master_id, []).extend(subrelease_videos or [])
    # A master has its subreleases' videos, and a release has its masters'
    for master_id in master_vertex_ids:
        if master_id in master_videos:
            videos[master_id] = _distinct_videos(master_videos[master_id])
    for release_id, masters in release_masters.items():
        combined = [
            video
            for master_id in sorted(masters)
            for video in master_videos.get(master_id, [])
        ]
        if combined:
            videos[release_id] = _distinct_videos(combined)
    return videos


def _distinct_videos(videos: Sequence[VideoDict]) -> list[VideoDict]:
    """
    Keep the first video of each URL.
    """
    seen: set[str] = set()
    distinct: list[VideoDict] = []
    for video in videos:
        if video["url"] not in seen:
            seen.add(video["url"])
            distinct.append(video)
    return distinct


def _get_neighbor_filters(
    *,
    countries: set[str] | None = None,
    formats: set[str] | None = None,
    formats_op: BooleanOp = BooleanOp.OR,
    genres: set[str] | None = None,
    labels: set[VertexLabel] | None = None,
    main_releases_only: bool = False,
    other_vertex: type[Vertex],
    role_column: Any = None,
    roles: set[str] | None = None,
    styles: set[str] | None = None,
    styles_op: BooleanOp = BooleanOp.OR,
    years: tuple[int | None, int | None] = (None, None),
) -> list[ColumnElement[bool] | BinaryExpression[bool]]:
    """
    Build the ``WHERE`` clauses that restrict neighbors, shared by every
    neighbor search.
    """
    clauses: list[ColumnElement[bool] | BinaryExpression[bool]] = [
        other_vertex.id.not_in(JUNK_VERTEX_IDS)
    ]
    if labels:
        clauses.append(other_vertex.label.in_(labels))
    if roles:
        clauses.append((Edge.name if role_column is None else role_column).in_(roles))
    # release & track filtering predicates
    predicates: list[ColumnElement[bool] | BinaryExpression[bool]] = []
    if countries:
        predicates.append(other_vertex.country.in_(countries))
    if formats:
        predicates.append(
            other_vertex.formats.overlap(formats)
            if formats_op == BooleanOp.OR
            else other_vertex.formats.contains(formats)
        )
    if genres:
        predicates.append(other_vertex.genres.overlap(genres))
    if main_releases_only:
        predicates.append(other_vertex.primacy.is_(True))
    if styles:
        predicates.append(
            other_vertex.styles.overlap(styles)
            if styles_op == BooleanOp.OR
            else other_vertex.styles.contains(styles)
        )
    if years[0] is not None:
        predicates.append(
            or_(other_vertex.year.is_(None), other_vertex.year >= years[0])
        )
    if years[1] is not None:
        predicates.append(
            or_(other_vertex.year.is_(None), other_vertex.year <= years[1])
        )
    if predicates:
        clauses.append(
            or_(
                other_vertex.label.in_(
                    [VertexLabel.ARTIST, VertexLabel.COMPANY, VertexLabel.MASTER]
                ),
                and_(*predicates),
            )
        )
    return clauses


async def get_vertex(
    session: AsyncSession, eid: int, label: VertexLabel, index: int = 0
) -> Vertex | None:
    """
    Get a vertex by its entity ID, label and index, or ``None`` if there is none.
    """
    try:
        vertex_id = make_vertex_id(label, eid, index)
    except ValueError:
        # Not something a vertex could have: an index on a non-track, say
        return None
    return await session.get(Vertex, vertex_id)


@profiled(lambda result: len(result[0]))
async def get_vertices_by_name(
    session: AsyncSession, name: str, label: VertexLabel | None = None, limit: int = 20
) -> tuple[Sequence[Vertex], dict[str, str], dict[str, str]]:
    """
    Search vertices by trigram similarity to a name, most similar first.

    Matches are the vertices whose whole name is similar to the search. They are
    ranked by how well the search fits the best-matching stretch of the name, then
    by how similar the whole name is. A name with a translation after it, such as
    ``Tropical Dandy＝トロピカル・ダンディー``, is only about half like its English
    part, but holds it exactly, so it ranks with the exact matches and not below
    every name of the same length that is one letter off.

    Returns the vertices, the title of the release that each track among them is
    on, by the track's vertex ID, and a summary of the artists of each release,
    master and track among them, by vertex ID.

    Case and diacritics are ignored. Fewer than three characters is too little to
    form a useful trigram, so no results are returned.

    Releases and tracks that are not primary are left out.
    """
    if len(name := name.strip()) < MINIMUM_NAME_LENGTH:
        return [], {}, {}
    # The ``%`` operator is true at or above this similarity. Postgres's default,
    # 0.3, lets in hundreds of thousands of loose matches for a common phrase
    # that all have to be fetched from the table and then ranked. These settings
    # apply to this transaction only.
    await session.execute(
        select(
            func.set_config(
                "pg_trgm.similarity_threshold", str(SIMILARITY_THRESHOLD), True
            ),
            func.set_config("work_mem", SEARCH_WORK_MEM, True),
            # Parallel workers share the bitmap through shared memory, which a
            # bitmap this size can exhaust: Docker gives Postgres 64MB of it
            func.set_config("max_parallel_workers_per_gather", "0", True),
        )
    )
    # Matches the expression of the ``ix_vertices_name_trigram`` index
    vertex_name = func.immutable_unaccent(Vertex.name)
    search_name = func.immutable_unaccent(name)
    score = func.similarity(vertex_name, search_name).label("score")
    # Only ranks the matches. As a filter it would match every name that has the
    # search as a word, which for a common word is most of them.
    fit = func.word_similarity(search_name, vertex_name).label("fit")
    query = (
        select(Vertex, score, fit)
        # ``%`` uses the index
        .where(vertex_name.op("%")(search_name))
        # The index covers only these, and uses its predicate only if the query
        # repeats it exactly. It is written out as text, not built from bound
        # parameters, because the planner cannot see through a parameter when it
        # reuses a plan.
        .where(text(SEARCHABLE_PREDICATE))
        .order_by(fit.desc(), score.desc(), Vertex.label, Vertex.name)
        .limit(limit)
    )
    if label is not None:
        query = query.where(Vertex.label == int(label))
    await explain_analyze(session, query, "search by name")
    vertices = [row[0] for row in (await session.execute(query)).all()]
    # Only the matches that are kept have their releases and artists looked up
    release_titles = await _get_release_titles(
        session=session,
        track_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.TRACK
        },
    )
    artists = await _get_release_artists(
        session=session,
        master_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.MASTER
        },
        release_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.RELEASE
        },
        track_vertex_ids={
            vertex.id for vertex in vertices if vertex.label == VertexLabel.TRACK
        },
    )
    return vertices, release_titles, artists


async def get_random_vertex(
    session: AsyncSession,
    label: VertexLabel | None = None,
    main_releases_only: bool = True,
) -> Vertex | None:
    """
    Get a random vertex, optionally with the given label, or ``None`` if there are
    none.

    Every vertex is stamped with a uniform random float at load time. Pick a
    point on that line and take the first vertex at or after it, wrapping around
    to the start of the line if there is none.

    With ``main_releases_only``, a release or track must be primary, as in the
    neighbor filters. Other vertices have no primacy and are never left out.
    """
    query = select(Vertex).order_by(Vertex.random).limit(1)
    if label is not None:
        query = query.where(Vertex.label == int(label))
    if main_releases_only:
        query = query.where(
            or_(
                Vertex.label.not_in((int(VertexLabel.RELEASE), int(VertexLabel.TRACK))),
                Vertex.primacy.is_(True),
            )
        )
    for position in (random.random(), 0.0):
        if (
            vertex := await session.scalar(query.where(Vertex.random >= position))
        ) is not None:
            return vertex
    return None
