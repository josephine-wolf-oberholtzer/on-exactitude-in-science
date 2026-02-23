import datetime
from typing import Any

import pytest
from maps.constants import Direction, VertexLabel
from maps.ids import make_vertex_id
from maps.models import SEARCHABLE_PREDICATE, Edge, Vertex
from maps.query import (
    _get_locality_videos,
    _get_release_artists,
    _get_release_titles,
    get_locality,
    get_random_vertex,
    get_vertices_by_name,
)
from sqlalchemy import event, insert, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession


async def insert_vertices(
    engine: AsyncEngine, *rows: tuple[int, VertexLabel, str]
) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": make_vertex_id(label, id_),
                    "eid": id_,
                    "label": int(label),
                    "index": 0,
                    "name": name,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                }
                for id_, label, name in rows
            ],
        )


def included_on(release_id: str, track_id: str) -> dict[str, Any]:
    """The edge that a track has to its release, which is stored from the track"""
    return {
        "this_id": track_id,
        "that_id": release_id,
        "direction": int(Direction.THIS_TO_THAT),
        "name": "Included On",
        "dataset": datetime.date(2026, 1, 1),
    }


@pytest.mark.asyncio
async def test_get_vertices_by_name_ignores_diacritics_and_case(
    engine: AsyncEngine,
) -> None:
    await insert_vertices(
        engine,
        (1, VertexLabel.ARTIST, "Björk"),
        (2, VertexLabel.ARTIST, "Sigur Rós"),
    )
    async with AsyncSession(engine) as session:
        for search, expected in [
            ("bjork", [1]),
            ("SIGUR ROS", [2]),
            ("Sigur Rós", [2]),
        ]:
            vertices, _, _ = await get_vertices_by_name(session, search)
            assert [v.eid for v in vertices] == expected


@pytest.mark.asyncio
async def test_get_vertices_by_name_orders_by_similarity(engine: AsyncEngine) -> None:
    await insert_vertices(
        engine,
        (1, VertexLabel.ARTIST, "Aphex Twin Remixes"),
        (2, VertexLabel.ARTIST, "Aphex Twin"),
        (3, VertexLabel.ARTIST, "Aphex Twins"),
    )
    async with AsyncSession(engine) as session:
        vertices, _, _ = await get_vertices_by_name(session, "Aphex Twin")
    # A name that holds the search whole, by words, outranks one a letter off
    assert [v.eid for v in vertices] == [2, 1, 3]


@pytest.mark.asyncio
async def test_get_vertices_by_name_ranks_a_translated_title_with_exact_matches(
    engine: AsyncEngine,
) -> None:
    # The English half is only about half of the whole name, but is all of it
    # that a search for the English half is looking for
    await insert_vertices(
        engine,
        (1, VertexLabel.MASTER, "Tropical Dance"),
        (2, VertexLabel.MASTER, "Tropical Danny"),
        (3, VertexLabel.MASTER, "Tropical Dandy＝トロピカル・ダンディー"),
        (4, VertexLabel.MASTER, "Tropical Dandi"),
    )
    async with AsyncSession(engine) as session:
        vertices, _, _ = await get_vertices_by_name(session, "Tropical Dandy")
    assert vertices[0].eid == 3


@pytest.mark.asyncio
async def test_get_vertices_by_name_restricts_by_label(engine: AsyncEngine) -> None:
    await insert_vertices(
        engine,
        (1, VertexLabel.ARTIST, "Warp Records"),
        (2, VertexLabel.COMPANY, "Warp Records"),
    )
    async with AsyncSession(engine) as session:
        both, _, _ = await get_vertices_by_name(session, "Warp Records")
        companies, _, _ = await get_vertices_by_name(
            session, "Warp Records", label=VertexLabel.COMPANY
        )
    assert {v.eid for v in both} == {1, 2}
    assert [v.eid for v in companies] == [2]


@pytest.mark.asyncio
async def test_get_vertices_by_name_respects_limit(engine: AsyncEngine) -> None:
    await insert_vertices(
        engine, *[(i, VertexLabel.ARTIST, f"Autechre {i}") for i in range(5)]
    )
    async with AsyncSession(engine) as session:
        vertices, _, _ = await get_vertices_by_name(session, "Autechre", limit=3)
        assert len(vertices) == 3


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["", "  ", "ab", " ab ", "Bj"])
async def test_get_vertices_by_name_requires_three_characters(
    name: str, engine: AsyncEngine
) -> None:
    await insert_vertices(engine, (1, VertexLabel.ARTIST, "Bjork"))
    async with AsyncSession(engine) as session:
        assert await get_vertices_by_name(session, name) == ([], {}, {})


@pytest.mark.asyncio
async def test_get_vertices_by_name_joins_a_track_to_its_release(
    engine: AsyncEngine,
) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": make_vertex_id(label, 7, index),
                    "eid": 7,
                    "label": int(label),
                    "index": index,
                    "name": name,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                    "primacy": label in (VertexLabel.RELEASE, VertexLabel.TRACK)
                    or None,
                }
                for label, index, name in [
                    (VertexLabel.RELEASE, 0, "Selected Ambient Works"),
                    (VertexLabel.TRACK, 1, "Xtal"),
                    # Same ID as a release, but not that release's track
                    (VertexLabel.ARTIST, 0, "Xtal Artist"),
                ]
            ],
        )
        await connection.execute(
            insert(Edge),
            [
                included_on("r7", "t7-1"),
                {
                    "this_id": "r7",
                    "that_id": "a7",
                    "direction": int(Direction.THIS_TO_THAT),
                    "name": "Released By",
                    "dataset": datetime.date(2026, 1, 1),
                },
            ],
        )
    async with AsyncSession(engine) as session:
        vertices, release_titles, artists = await get_vertices_by_name(session, "Xtal")
    assert {VertexLabel(v.label) for v in vertices} == {
        VertexLabel.TRACK,
        VertexLabel.ARTIST,
    }
    # Only the track has a release, though the artist has its ID
    assert release_titles == {"t7-1": "Selected Ambient Works"}
    # The track has none of its own, and so has its release's, and the artist,
    # which has the ID of the release, is not given any
    assert artists == {"t7-1": "Xtal Artist"}


@pytest.mark.asyncio
async def test_get_vertices_by_name_excludes_loose_matches(
    engine: AsyncEngine,
) -> None:
    await insert_vertices(
        engine,
        (1, VertexLabel.ARTIST, "Aphex Twin"),
        # Similarity of about 0.33: a match at Postgres's default threshold of 0.3
        (2, VertexLabel.ARTIST, "Aphex Twin Selected Ambient Works"),
        # About 0.44: close enough
        (3, VertexLabel.ARTIST, "Aphex Twin Remixes Vol 2"),
    )
    async with AsyncSession(engine) as session:
        vertices, _, _ = await get_vertices_by_name(session, "Aphex Twin")
    assert [v.eid for v in vertices] == [1, 3]


@pytest.mark.asyncio
async def test_get_vertices_by_name_threshold_applies_to_one_transaction(
    engine: AsyncEngine,
) -> None:
    await insert_vertices(engine, (1, VertexLabel.ARTIST, "Björk"))
    setting = text("SELECT current_setting('pg_trgm.similarity_threshold')")
    async with AsyncSession(engine) as session:
        await get_vertices_by_name(session, "bjork")
        assert await session.scalar(setting) == "0.4"
        await session.rollback()
        # Back to the default, so that nothing else sharing the connection is
        # affected
        assert await session.scalar(setting) == "0.3"


@pytest.mark.asyncio
async def test_get_vertices_by_name_joins_releases_after_limiting(
    engine: AsyncEngine,
) -> None:
    async with engine.begin() as connection:
        rows = [
            (VertexLabel.RELEASE, 1, 0, "First Release"),
            (VertexLabel.RELEASE, 2, 0, "Second Release"),
            (VertexLabel.RELEASE, 3, 0, "Third Release"),
            (VertexLabel.TRACK, 1, 1, "Xtal"),
            (VertexLabel.TRACK, 2, 1, "Xtal Mix"),
            (VertexLabel.TRACK, 3, 1, "Xtal Mix Two"),
        ]
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": make_vertex_id(label, eid, index),
                    "eid": eid,
                    "label": int(label),
                    "index": index,
                    "name": name,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                    "primacy": True,
                }
                for label, eid, index, name in rows
            ],
        )
        await connection.execute(
            insert(Edge),
            [included_on(f"r{i}", f"t{i}-1") for i in (1, 2, 3)],
        )
    async with AsyncSession(engine) as session:
        vertices, release_titles, _ = await get_vertices_by_name(
            session, "Xtal", label=VertexLabel.TRACK, limit=2
        )
    # The most similar two, still in order, and the releases of only those
    assert [v.name for v in vertices] == ["Xtal", "Xtal Mix"]
    assert release_titles == {"t1-1": "First Release", "t2-1": "Second Release"}


@pytest.mark.asyncio
async def test_get_vertices_by_name_leaves_out_non_primary_releases_and_tracks(
    engine: AsyncEngine,
) -> None:
    rows = [
        # (label, eid, index, primacy)
        (VertexLabel.ARTIST, 1, 0, None),
        (VertexLabel.COMPANY, 2, 0, None),
        (VertexLabel.MASTER, 3, 0, None),
        (VertexLabel.RELEASE, 4, 0, True),
        (VertexLabel.RELEASE, 5, 0, False),
        # A release without a primacy is not known to be primary
        (VertexLabel.RELEASE, 6, 0, None),
        (VertexLabel.TRACK, 4, 1, True),
        (VertexLabel.TRACK, 5, 1, False),
    ]
    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": make_vertex_id(label, eid, index),
                    "eid": eid,
                    "label": int(label),
                    "index": index,
                    "name": "Purple Rain",
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                    "primacy": primacy,
                }
                for label, eid, index, primacy in rows
            ],
        )
    async with AsyncSession(engine) as session:
        vertices, _, _ = await get_vertices_by_name(session, "Purple Rain", limit=20)
    assert {make_vertex_id(VertexLabel(v.label), v.eid, v.index) for v in vertices} == {
        "a1",
        "c2",
        "m3",
        "r4",
        "t4-1",
    }


NAME_FILTER = "immutable_unaccent(name) % immutable_unaccent({})"


async def _plan(session: AsyncSession, sql: str) -> str:
    # A tiny table is read in full whatever the indexes, unless that is ruled out
    await session.execute(text("SET LOCAL enable_seqscan = off"))
    rows = await session.execute(text(sql))
    return "\n".join(row[0] for row in rows)


@pytest.mark.asyncio
async def test_name_index_covers_only_what_a_search_looks_at(
    engine: AsyncEngine,
) -> None:
    async with AsyncSession(engine) as session:
        definition = await session.scalar(
            text(
                "SELECT indexdef FROM pg_indexes "
                "WHERE indexname = 'ix_vertices_name_trigram'"
            )
        )
    assert definition is not None
    assert "USING gin" in definition
    # Postgres normalizes the predicate, so compare its parts
    assert "WHERE" in definition
    assert "primacy IS TRUE" in definition


@pytest.mark.asyncio
async def test_a_query_with_the_predicate_uses_the_name_index(
    engine: AsyncEngine,
) -> None:
    where = NAME_FILTER.format("'xtal'")
    async with AsyncSession(engine) as session:
        with_predicate = await _plan(
            session,
            f"EXPLAIN SELECT id FROM vertices WHERE {where} AND {SEARCHABLE_PREDICATE}",
        )
        without = await _plan(session, f"EXPLAIN SELECT id FROM vertices WHERE {where}")
    assert "ix_vertices_name_trigram" in with_predicate
    # It holds only some of the vertices, so it cannot answer for all of them
    assert "ix_vertices_name_trigram" not in without


@pytest.mark.asyncio
async def test_the_predicate_is_usable_in_a_plan_that_is_reused(
    engine: AsyncEngine,
) -> None:
    """
    A parameter's value is unknown to a generic plan, which a prepared statement
    switches to after a few runs, so the predicate must not contain one.
    """
    name = NAME_FILTER.format("$1")
    async with AsyncSession(engine) as session:
        await session.execute(text("SET LOCAL plan_cache_mode = force_generic_plan"))
        await session.execute(
            text(
                f"PREPARE literal(text) AS SELECT id FROM vertices "
                f"WHERE {name} AND {SEARCHABLE_PREDICATE}"
            )
        )
        await session.execute(
            text(
                f"PREPARE parameterized(text, int, int) AS SELECT id FROM vertices "
                f"WHERE {name} AND CASE WHEN label IN ($2, $3) "
                f"THEN primacy IS TRUE ELSE true END"
            )
        )
        literal = await _plan(session, "EXPLAIN EXECUTE literal('xtal')")
        parameterized = await _plan(
            session, "EXPLAIN EXECUTE parameterized('xtal', 3, 4)"
        )
    assert "ix_vertices_name_trigram" in literal
    assert "ix_vertices_name_trigram" not in parameterized


@pytest.mark.asyncio
async def test_get_vertices_by_name_sends_the_predicate_without_parameters(
    engine: AsyncEngine,
) -> None:
    await insert_vertices(engine, (1, VertexLabel.ARTIST, "Björk"))
    statements: list[str] = []

    def record(conn: object, cursor: object, statement: str, *args: object) -> None:
        statements.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", record)
    try:
        async with AsyncSession(engine) as session:
            await get_vertices_by_name(session, "bjork", label=VertexLabel.ARTIST)
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", record)
    [search] = [s for s in statements if "similarity(" in s and "LIMIT" in s]
    assert SEARCHABLE_PREDICATE in search


@pytest.mark.asyncio
async def test_get_vertices_by_name_raises_work_mem_for_one_transaction(
    engine: AsyncEngine,
) -> None:
    await insert_vertices(engine, (1, VertexLabel.ARTIST, "Björk"))
    setting = text("SELECT current_setting('work_mem')")
    async with AsyncSession(engine) as session:
        before = await session.scalar(setting)
        await get_vertices_by_name(session, "bjork")
        assert await session.scalar(setting) == "64MB"
        assert (
            await session.scalar(
                text("SELECT current_setting('max_parallel_workers_per_gather')")
            )
            == "0"
        )
        await session.rollback()
        assert await session.scalar(setting) == before


async def _insert_junk_graph(engine: AsyncEngine) -> None:
    """
    An artist, a release of theirs, and the junk company, which they both have
    edges to, and which is the only way to another artist.
    """
    await insert_vertices(
        engine,
        (1, VertexLabel.ARTIST, "Center"),
        (1, VertexLabel.RELEASE, "Release"),
        (212, VertexLabel.COMPANY, ""),
        (2, VertexLabel.ARTIST, "Behind Junk"),
    )
    # (this, that, name): the child's edge to its parent is stored the other way
    # round as well, as every edge is stored from both ends
    edges = [
        ("a1", "r1", "Member Of"),
        ("a1", "c212", "Member Of"),
        ("a1", "c212", "Label"),
        ("r1", "c212", "Label"),
        ("a2", "c212", "Label"),
    ]
    rows = []
    for this_id, that_id, name in edges:
        for a, b, direction in [
            (this_id, that_id, Direction.THAT_TO_THIS),
            (that_id, this_id, Direction.THIS_TO_THAT),
        ]:
            rows.append(
                {
                    "this_id": a,
                    "that_id": b,
                    "direction": int(direction),
                    "name": name,
                    "dataset": datetime.date(2026, 1, 1),
                }
            )
    async with engine.begin() as connection:
        await connection.execute(insert(Edge), rows)


@pytest.mark.asyncio
async def test_get_locality_leaves_out_the_junk_vertices_and_their_edges(
    engine: AsyncEngine,
) -> None:
    await _insert_junk_graph(engine)
    async with AsyncSession(engine) as session:
        (
            vertices,
            edges,
            child_counts,
            edge_counts,
            distances,
            videos,
            release_titles,
            artists,
            vertex_edge_counts,
            center_neighbor_count,
        ) = await get_locality(
            session=session,
            center_eid=1,
            center_label=VertexLabel.ARTIST,
            main_releases_only=False,
        )
    ids = {vertex.id for vertex in vertices}
    # Not as a neighbor, nor as a way to the artist behind it
    assert ids == {"a1", "r1"}
    assert set(distances) == ids
    assert center_neighbor_count == 1
    assert {(e.this_id, e.that_id) for e in edges} == {("a1", "r1")}
    # Nor in the counts of edges and children
    assert edge_counts == {"Member Of": 1}
    # Every vertex has a count of all the edges stored from it
    # No master, so no videos shared
    assert videos == {}
    # The release has no artist, and there are no tracks
    assert release_titles == {}
    assert artists == {"r1": "Various"}
    assert set(vertex_edge_counts) == ids
    # Every edge is counted, those to a junk vertex too
    assert vertex_edge_counts == {"a1": 3, "r1": 2}
    assert child_counts == {"a1": 1, "r1": 0}


@pytest.mark.asyncio
async def test_get_locality_of_a_junk_vertex_is_not_found(
    engine: AsyncEngine,
) -> None:
    await _insert_junk_graph(engine)
    async with AsyncSession(engine) as session:
        with pytest.raises(RuntimeError):
            await get_locality(
                session=session, center_eid=212, center_label=VertexLabel.COMPANY
            )


@pytest.mark.asyncio
async def test_get_locality_leaves_out_every_junk_vertex(
    engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _insert_junk_graph(engine)
    monkeypatch.setattr("maps.query.JUNK_VERTEX_IDS", ("c212", "r1"))
    async with AsyncSession(engine) as session:
        vertices, edges, *_ = await get_locality(
            session=session,
            center_eid=1,
            center_label=VertexLabel.ARTIST,
            main_releases_only=False,
        )
    assert {vertex.id for vertex in vertices} == {"a1"}
    assert edges == []


async def _insert_primacy_graph(engine: AsyncEngine) -> None:
    """
    An artist with a main release, a reissue, a release that is not known to be
    either, and a company; and a second artist on the reissue only.
    """
    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": make_vertex_id(label, id_),
                    "eid": id_,
                    "label": int(label),
                    "index": 0,
                    "name": name,
                    "primacy": primacy,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                }
                for id_, label, name, primacy in [
                    (1, VertexLabel.ARTIST, "Center", None),
                    (1, VertexLabel.RELEASE, "Main", True),
                    (2, VertexLabel.RELEASE, "Reissue", False),
                    (3, VertexLabel.RELEASE, "Unknown", None),
                    (1, VertexLabel.COMPANY, "Company", None),
                    (2, VertexLabel.ARTIST, "Behind Reissue", None),
                ]
            ],
        )
        rows = []
        for this_id, that_id in [
            ("a1", "r1"),
            ("a1", "r2"),
            ("a1", "r3"),
            ("a1", "c1"),
            ("a2", "r2"),
        ]:
            for a, b, direction in [
                (this_id, that_id, Direction.THAT_TO_THIS),
                (that_id, this_id, Direction.THIS_TO_THAT),
            ]:
                rows.append(
                    {
                        "this_id": a,
                        "that_id": b,
                        "direction": int(direction),
                        "name": "Released",
                        "dataset": datetime.date(2026, 1, 1),
                    }
                )
        await connection.execute(insert(Edge), rows)


@pytest.mark.asyncio
async def test_get_locality_can_leave_out_releases_that_are_not_main(
    engine: AsyncEngine,
) -> None:
    await _insert_primacy_graph(engine)
    async with AsyncSession(engine) as session:
        both = {}
        for only in (True, False):
            vertices, _, _, _, distances, _, _, _, _, count = await get_locality(
                session=session,
                center_eid=1,
                center_label=VertexLabel.ARTIST,
                main_releases_only=only,
            )
            both[only] = ({v.id for v in vertices}, count, set(distances))
    # Only the main release, and not what is behind a reissue. Artists and
    # companies have no primacy, and are kept.
    assert both[True] == ({"a1", "r1", "c1"}, 2, {"a1", "r1", "c1"})
    everything = {"a1", "r1", "r2", "r3", "c1", "a2"}
    assert both[False] == (everything, 4, everything)


@pytest.mark.asyncio
async def test_get_locality_pages_and_counts_only_main_releases(
    engine: AsyncEngine,
) -> None:
    await _insert_primacy_graph(engine)
    async with AsyncSession(engine) as session:
        vertices, _, _, _, _, _, _, _, _, count = await get_locality(
            session=session,
            center_eid=1,
            center_label=VertexLabel.ARTIST,
            center_limit=1,
            main_releases_only=True,
            offset=1,
        )
    # Of the two neighbors that remain, the second, and nothing past it
    assert count == 2
    assert {v.id for v in vertices} == {"a1", "r1"}


@pytest.mark.asyncio
async def test_get_locality_filters_by_role(engine: AsyncEngine) -> None:
    await _insert_primacy_graph(engine)
    async with AsyncSession(engine) as session:
        found = {}
        for roles in ({"Released"}, {"Nope"}, {"Nope", "Released"}):
            vertices, _, _, _, _, _, _, _, _, count = await get_locality(
                session=session,
                center_eid=1,
                center_label=VertexLabel.ARTIST,
                main_releases_only=False,
                roles=roles,
            )
            found[tuple(sorted(roles))] = ({v.id for v in vertices}, count)
    # Every edge of the center's is named Released, and no others are
    everything = {"a1", "r1", "r2", "r3", "c1", "a2"}
    assert found[("Released",)] == (everything, 4)
    assert found[("Nope",)] == ({"a1"}, 0)
    assert found[("Nope", "Released")] == (everything, 4)


@pytest.mark.asyncio
async def test_get_locality_reads_the_centers_edges_before_filtering_them_by_role(
    engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Filtering them by name in the same query makes the planner choose a scan of
    # every edge there is: it must be a step of its own
    await _insert_primacy_graph(engine)
    statements: dict[str, str] = {}

    async def capture(session: AsyncSession, statement: Any, label: str) -> None:
        statements[label] = str(
            statement.compile(dialect=postgresql.dialect())
        ).replace("\n", " ")

    monkeypatch.setattr("maps.query.explain_analyze", capture)
    async with AsyncSession(engine) as session:
        for roles in (None, {"Released"}):
            statements.clear()
            await get_locality(
                session=session,
                center_eid=1,
                center_label=VertexLabel.ARTIST,
                roles=roles,
            )
            for label in ("center neighbor count", "center neighbor page"):
                sql = statements[label]
                assert ("AS MATERIALIZED" in sql) is bool(roles), (roles, label)
                assert ("center_edges" in sql) is bool(roles)


@pytest.mark.asyncio
async def test_get_locality_turns_jit_off_for_its_transaction(
    engine: AsyncEngine,
) -> None:
    await _insert_primacy_graph(engine)
    async with AsyncSession(engine) as session:
        assert await session.scalar(text("SHOW jit")) == "on"
        await session.rollback()
        await get_locality(
            session=session, center_eid=1, center_label=VertexLabel.ARTIST
        )
        assert await session.scalar(text("SHOW jit")) == "off"
        await session.rollback()
        # Only for that transaction
        assert await session.scalar(text("SHOW jit")) == "on"


@pytest.mark.asyncio
async def test_get_locality_videos_shares_those_of_a_masters_subreleases(
    engine: AsyncEngine,
) -> None:
    def video(name: str) -> dict[str, str]:
        return {"title": name, "url": f"https://youtu.be/{name}"}

    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": id_,
                    "eid": int(id_[1:]),
                    "label": int(label),
                    "index": 0,
                    "name": id_,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                    "primacy": True if label == VertexLabel.RELEASE else None,
                    "videos": videos,
                }
                for id_, label, videos in [
                    ("m1", VertexLabel.MASTER, None),
                    ("r10", VertexLabel.RELEASE, [video("a"), video("b")]),
                    ("r2", VertexLabel.RELEASE, [video("b"), video("c")]),
                    ("r3", VertexLabel.RELEASE, []),
                    ("r4", VertexLabel.RELEASE, None),
                    # Has videos, and no master
                    ("r5", VertexLabel.RELEASE, [video("z")]),
                    # Another master, whose subrelease has none
                    ("m2", VertexLabel.MASTER, None),
                    ("r6", VertexLabel.RELEASE, []),
                    # Has videos, and the master that stands for having none
                    ("m0", VertexLabel.MASTER, None),
                    ("r7", VertexLabel.RELEASE, [video("y")]),
                    ("r8", VertexLabel.RELEASE, [video("x")]),
                ]
            ],
        )
        rows = []
        for master, release in [
            ("m1", "r10"),
            ("m1", "r2"),
            ("m1", "r3"),
            ("m1", "r4"),
            ("m2", "r6"),
            ("m0", "r7"),
            ("m0", "r8"),
        ]:
            for a, b, direction in [
                (master, release, Direction.THAT_TO_THIS),
                (release, master, Direction.THIS_TO_THAT),
            ]:
                rows.append(
                    {
                        "this_id": a,
                        "that_id": b,
                        "direction": int(direction),
                        "name": "Subrelease Of",
                        "dataset": datetime.date(2026, 1, 1),
                    }
                )
        await connection.execute(insert(Edge), rows)
    async with AsyncSession(engine) as session:
        videos = await _get_locality_videos(
            session=session,
            master_vertex_ids={"m0", "m1", "m2"},
            release_vertex_ids={"r10", "r2", "r3", "r4", "r5", "r6", "r7", "r8"},
        )
    urls = lambda id_: [v["title"] for v in videos[id_]]
    # Ordered by the subrelease they came from, by number, and each once
    assert urls("r10") == urls("r2") == urls("r3") == urls("r4") == urls("m1")
    assert urls("m1") == ["b", "c", "a"]
    # None where there are none, and none for what has no master, or has the one
    # that stands for having none, or is it
    assert set(videos) == {"m1", "r10", "r2", "r3", "r4"}


@pytest.mark.asyncio
async def test_get_release_titles_finds_the_release_a_track_is_on(
    engine: AsyncEngine,
) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": id_,
                    "eid": 1,
                    "label": int(label),
                    "index": 0,
                    "name": name,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                }
                for id_, label, name in [
                    ("r1", VertexLabel.RELEASE, "Windowlicker"),
                    ("t1", VertexLabel.TRACK, "Title"),
                    ("t3", VertexLabel.TRACK, "Not asked"),
                ]
            ],
        )
        await connection.execute(
            insert(Edge),
            [
                {
                    "this_id": this_id,
                    "that_id": that_id,
                    "direction": int(direction),
                    "name": "Included On",
                    "dataset": datetime.date(2026, 1, 1),
                }
                for this_id, that_id, direction in [
                    ("t1", "r1", Direction.THIS_TO_THAT),
                    ("r1", "t1", Direction.THAT_TO_THIS),
                    ("t3", "r1", Direction.THIS_TO_THAT),
                ]
            ],
        )
    async with AsyncSession(engine) as session:
        titles = await _get_release_titles(session=session, track_vertex_ids={"t1"})
    # Only the tracks that were asked for
    assert titles == {"t1": "Windowlicker"}


@pytest.mark.asyncio
async def test_get_release_artists_summarizes_artists_by_vertex_id(
    engine: AsyncEngine,
) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            insert(Vertex),
            [
                {
                    "id": id_,
                    "eid": int(id_.split("-")[0][1:]),
                    "label": int(label),
                    "index": int(id_.split("-")[1]) if "-" in id_ else 0,
                    "name": name,
                    "random": 0.5,
                    "dataset": datetime.date(2026, 1, 1),
                    "primacy": primacy,
                }
                for id_, label, name, primacy in [
                    ("a2", VertexLabel.ARTIST, "Beta", None),
                    ("a10", VertexLabel.ARTIST, "Gamma", None),
                    ("a1", VertexLabel.ARTIST, "Alpha", None),
                    ("a3", VertexLabel.ARTIST, "Track Artist", None),
                    ("r1", VertexLabel.RELEASE, "Duo", True),
                    ("r2", VertexLabel.RELEASE, "Compilation", True),
                    ("r3", VertexLabel.RELEASE, "Remix", False),
                    ("r4", VertexLabel.RELEASE, "Nobody", True),
                    ("m1", VertexLabel.MASTER, "Duo", None),
                    ("m2", VertexLabel.MASTER, "Nothing", None),
                    ("m0", VertexLabel.MASTER, "None", None),
                    ("t2-1", VertexLabel.TRACK, "Own", True),
                    ("t1-1", VertexLabel.TRACK, "Inherits", True),
                ]
            ],
        )
        edges = [
            # By entity ID, not by the order of the IDs as text, so a10 is last
            ("r1", "a10", "Released By"),
            ("r1", "a2", "Released By"),
            ("r1", "a1", "Released By"),
            ("r2", "a1", "Released By"),
            ("r3", "a2", "Released By"),
            ("t2-1", "a3", "Released By"),
            ("t2-1", "r2", "Included On"),
            ("t1-1", "r1", "Included On"),
        ]
        rows = [
            {
                "this_id": a,
                "that_id": b,
                "direction": int(Direction.THIS_TO_THAT),
                "name": name,
                "dataset": datetime.date(2026, 1, 1),
            }
            for a, b, name in edges
        ]
        # The master is read from its end, and has a main release and one that is not
        for master, release in [("m1", "r1"), ("m1", "r3"), ("m0", "r1")]:
            rows.append(
                {
                    "this_id": master,
                    "that_id": release,
                    "direction": int(Direction.THAT_TO_THIS),
                    "name": "Subrelease Of",
                    "dataset": datetime.date(2026, 1, 1),
                }
            )
        await connection.execute(insert(Edge), rows)
    async with AsyncSession(engine) as session:
        artists = await _get_release_artists(
            session=session,
            master_vertex_ids={"m0", "m1", "m2"},
            release_vertex_ids={"r1", "r2", "r4"},
            track_vertex_ids={"t1-1", "t2-1"},
        )
    assert artists == {
        "r1": "Alpha, Beta, Gamma",
        "r2": "Alpha",
        # No artists
        "r4": "Various",
        # Its main release's, and none for a master with no main release or a junk one
        "m1": "Alpha, Beta, Gamma",
        # A track's own, or else its release's
        "t2-1": "Track Artist",
        "t1-1": "Alpha, Beta, Gamma",
    }


@pytest.mark.asyncio
async def test_get_random_vertex_main_releases_only_skips_non_primary(
    engine: AsyncEngine,
) -> None:
    await insert_vertices(
        engine,
        (1, VertexLabel.RELEASE, "Main"),
        (2, VertexLabel.RELEASE, "Reissue"),
        (3, VertexLabel.TRACK, "Reissue Track"),
        (4, VertexLabel.ARTIST, "Artist"),
    )
    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE vertices SET primacy = true WHERE eid = 1")
        )
    async with AsyncSession(engine) as session:
        for label in (VertexLabel.RELEASE, VertexLabel.TRACK):
            only = await get_random_vertex(session, label=label)
            assert (only.eid if only else None) == (
                1 if label == VertexLabel.RELEASE else None
            )
        # Vertices without a primacy, such as artists, are never left out
        artist = await get_random_vertex(session, label=VertexLabel.ARTIST)
        assert artist is not None and artist.eid == 4
        everything = await get_random_vertex(
            session, label=VertexLabel.TRACK, main_releases_only=False
        )
        assert everything is not None and everything.eid == 3
