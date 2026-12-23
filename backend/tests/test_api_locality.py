import logging
import math
from types import SimpleNamespace

import httpx
import pytest
from maps.constants import Direction, VertexLabel
from maps.ids import parse_vertex_id
from maps.query import CENTER_LIMIT, NEIGHBOR_LIMIT, center_page_size
from sqlalchemy.ext.asyncio import AsyncEngine

LABELS = ["artist", "company", "master", "release", "track"]


@pytest.mark.asyncio
@pytest.mark.parametrize("label", LABELS)
async def test_locality(
    label: str, client: httpx.AsyncClient, loaded_engine: AsyncEngine
) -> None:
    # Find an entity that exists
    entity = (await client.get("/random/", params={"label": label})).json()
    response = await client.get(
        "/locality/",
        params={"eid": entity["id"], "index": entity["index"], "label": label},
    )
    assert response.status_code == 200
    body = response.json()
    vertices = {vertex["id"]: vertex for vertex in body["vertices"]}
    # The center vertex is in the locality, at distance zero
    center = vertices[body["id"]]
    assert (center["eid"], center["label"], center["distance"]) == (
        entity["id"],
        label,
        0,
    )
    # Every vertex's ID says what the vertex is
    for vertex_id, vertex in vertices.items():
        assert parse_vertex_id(vertex_id) == (
            VertexLabel[vertex["label"].upper()],
            vertex["eid"],
            vertex.get("index", 0),
        )
    # Every edge connects vertices that are in the locality, and is there once,
    # from its lower end
    for edge in body["edges"]:
        assert edge["this_id"] in vertices
        assert edge["that_id"] in vertices
        assert edge["this_id"] <= edge["that_id"]
    keys = [
        (e["this_id"], e["that_id"], e["direction"], e["name"]) for e in body["edges"]
    ]
    assert len(keys) == len(set(keys))
    pagination = body["pagination"]
    assert pagination["page"] == 1
    assert pagination["total"] >= 0
    assert pagination["page_count"] >= 0


@pytest.mark.asyncio
async def test_locality_not_found(
    client: httpx.AsyncClient, loaded_engine: AsyncEngine
) -> None:
    response = await client.get(
        "/locality/", params={"eid": 999999999, "label": "artist"}
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_locality_logs_profiling(
    client: httpx.AsyncClient,
    loaded_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    entity = (await client.get("/random/", params={"label": "artist"})).json()
    with caplog.at_level(logging.INFO, logger="maps.query"):
        response = await client.get(
            "/locality/", params={"eid": entity["id"], "label": "artist"}
        )
    assert response.status_code == 200
    logged = {record.getMessage().split(" took ")[0] for record in caplog.records}
    assert logged >= {
        "get_locality",
        "_get_locality_center_neighbors",
        "_get_locality_edges",
        "_get_locality_child_counts",
        "_get_locality_edge_counts",
        "_get_locality_center_edge_counts",
    }
    # The overall time comes last, after the pieces it is made of
    assert caplog.records[-1].getMessage().startswith("get_locality took ")


EXPLAINED = {
    "center neighbor count",
    "center neighbor page",
    "neighbors",
    "edges",
    "child counts",
    "edge counts",
}


def _explained(caplog: pytest.LogCaptureFixture) -> dict[str, str]:
    return {
        record.getMessage().split("\n")[0].removeprefix("EXPLAIN ANALYZE "): (
            record.getMessage()
        )
        for record in caplog.records
        if record.name == "maps.explain" and record.levelno == logging.DEBUG
    }


@pytest.mark.asyncio
async def test_locality_logs_explain_analyze_when_enabled(
    client: httpx.AsyncClient,
    loaded_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    # An artist with nothing but junk neighbors, which are left out, has an empty
    # page, and then there are no neighbors to look up: so pick one with some
    busiest = await _busiest_artist(client)
    if busiest["pagination"]["total"] < 1:
        pytest.skip("No artist in the test data has a neighbor")
    eid = next(v["eid"] for v in busiest["vertices"] if v["id"] == busiest["id"])
    with caplog.at_level(logging.DEBUG, logger="maps.explain"):
        response = await client.get(
            "/locality/", params={"eid": eid, "label": "artist"}
        )
    assert response.status_code == 200
    explained = _explained(caplog)
    assert EXPLAINED <= set(explained)
    for label, message in explained.items():
        assert "Execution Time" in message, label
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


@pytest.mark.asyncio
async def test_locality_explains_filtered_queries(
    client: httpx.AsyncClient,
    loaded_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    entity = (await client.get("/random/", params={"label": "artist"})).json()
    with caplog.at_level(logging.DEBUG, logger="maps.explain"):
        response = await client.get(
            "/locality/",
            params={
                "countries": ["US", "it's"],
                "eid": entity["id"],
                "formats": ["CD", "Vinyl"],
                "genres": ["Rock"],
                "label": "artist",
                "labels": ["release", "artist"],
                "roles": ["Released", "50% : off"],
                "styles": ["Pop Rock"],
                "years": "1960:2000",
            },
        )
    # The filters may leave nothing to find, so some queries may never run.
    # Those that do run must all be explainable, and explaining must not
    # disturb the request.
    assert response.status_code in (200, 404)
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]
    if response.status_code == 200:
        assert {"center neighbor count", "center neighbor page"} <= set(
            _explained(caplog)
        )


@pytest.mark.asyncio
async def test_locality_does_not_explain_by_default(
    client: httpx.AsyncClient,
    loaded_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    entity = (await client.get("/random/", params={"label": "artist"})).json()
    with caplog.at_level(logging.INFO):
        await client.get("/locality/", params={"eid": entity["id"], "label": "artist"})
    assert not _explained(caplog)


def test_center_page_size() -> None:
    # The center vertex takes a slot of the total, which a small total leaves less of
    assert center_page_size(50, 500) == 50
    assert center_page_size(50, 20) == 19
    assert center_page_size(50, 2) == 1


async def _busiest_artist(client: httpx.AsyncClient) -> dict:
    """The artist with the most neighbors, with the response for it."""
    best: dict = {}
    for _ in range(20):
        entity = (await client.get("/random/", params={"label": "artist"})).json()
        body = (
            await client.get(
                "/locality/", params={"eid": entity["id"], "label": "artist"}
            )
        ).json()
        if body["pagination"]["total"] >= best.get("pagination", {}).get("total", 0):
            best = body
    return best


@pytest.mark.asyncio
async def test_locality_pages_by_center_limit_and_caps_by_size(
    client: httpx.AsyncClient,
    loaded_engine: AsyncEngine,
) -> None:
    busiest = await _busiest_artist(client)
    total = busiest["pagination"]["total"]
    if total < 6:
        pytest.skip("No artist in the test data has six neighbors")
    eid = next(v["eid"] for v in busiest["vertices"] if v["id"] == busiest["id"])

    async def center_neighbors(page: int, total_limit: int) -> tuple[set[str], dict]:
        body = (
            await client.get(
                "/locality/",
                params={
                    "center_limit": 5,
                    "eid": eid,
                    "label": "artist",
                    "page": page,
                    "total_limit": total_limit,
                },
            )
        ).json()
        center = body["id"]
        near = {v["id"] for v in body["vertices"] if v["distance"] == 1}
        assert len(body["vertices"]) <= total_limit
        assert center not in near
        return near, body

    # The total limit is the most vertices in all. The page is the center limit's.
    first, body = await center_neighbors(1, 500)
    assert body["pagination"]["page_size"] == 5
    assert body["pagination"]["page_count"] == math.ceil(total / 5)
    assert len(first) == 5
    second, _ = await center_neighbors(2, 500)
    assert first.isdisjoint(second)
    # A small total limit lowers the page, as the center vertex takes a slot
    _, small = await center_neighbors(1, 5)
    assert small["pagination"]["page_size"] == 4


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({}, (CENTER_LIMIT, NEIGHBOR_LIMIT)),
        ({"center_limit": "5", "neighbor_limit": "5"}, (5, 5)),
        ({"center_limit": "250", "neighbor_limit": "50"}, (250, 50)),
    ],
)
async def test_locality_passes_center_and_neighbor_limits(
    params: dict[str, str],
    expected: tuple[int, int],
    client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: dict[str, object] = {}

    async def fake(**kwargs: object) -> tuple:
        seen.update(kwargs)
        raise RuntimeError("stop")

    monkeypatch.setattr("maps.api.locality.query_locality", fake)
    response = await client.get(
        "/locality/", params={"eid": 1, "label": "artist", **params}
    )
    assert response.status_code == 404
    assert (seen["center_limit"], seen["neighbor_limit"]) == expected


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("params", "expected"),
    [
        # Within each other: left as they are
        (
            {"center_limit": "20", "neighbor_limit": "10", "total_limit": "100"},
            (20, 10),
        ),
        # The center limit is no more than the total limit
        ({"center_limit": "50", "total_limit": "20"}, (20, 10)),
        # The neighbor limit is no more than the center limit
        ({"center_limit": "6", "neighbor_limit": "30"}, (6, 6)),
        # Both, in order: the total limit clamps the center limit, which clamps
        # the neighbor limit
        ({"center_limit": "100", "neighbor_limit": "40", "total_limit": "8"}, (8, 8)),
        ({"neighbor_limit": "50", "total_limit": "5"}, (5, 5)),
    ],
)
async def test_locality_clamps_center_limit_to_total_and_neighbor_limit_to_center(
    params: dict[str, str],
    expected: tuple[int, int],
    client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: dict[str, object] = {}

    async def fake(**kwargs: object) -> tuple:
        seen.update(kwargs)
        raise RuntimeError("stop")

    monkeypatch.setattr("maps.api.locality.query_locality", fake)
    response = await client.get(
        "/locality/", params={"eid": 1, "label": "artist", **params}
    )
    assert response.status_code == 404
    assert (seen["center_limit"], seen["neighbor_limit"]) == expected


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "params",
    [
        {"center_limit": "4"},
        {"center_limit": "251"},
        {"neighbor_limit": "4"},
        {"neighbor_limit": "51"},
        {"total_limit": "4"},
        {"total_limit": "1001"},
    ],
)
async def test_locality_rejects_limits_out_of_range(
    params: dict[str, str], client: httpx.AsyncClient
) -> None:
    response = await client.get(
        "/locality/", params={"eid": 1, "label": "artist", **params}
    )
    assert response.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({}, ("or", "or")),
        ({"formats_op": "and"}, ("and", "or")),
        ({"styles_op": "and"}, ("or", "and")),
        ({"formats_op": "and", "styles_op": "and"}, ("and", "and")),
    ],
)
async def test_locality_passes_boolean_ops(
    params: dict[str, str],
    expected: tuple[str, str],
    client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: dict[str, object] = {}

    async def fake(**kwargs: object) -> tuple:
        seen.update(kwargs)
        raise RuntimeError("stop")

    monkeypatch.setattr("maps.api.locality.query_locality", fake)
    response = await client.get(
        "/locality/", params={"eid": 1, "label": "artist", **params}
    )
    assert response.status_code == 404
    assert (seen["formats_op"], seen["styles_op"]) == expected


@pytest.mark.asyncio
async def test_locality_rejects_unknown_boolean_op(
    client: httpx.AsyncClient,
) -> None:
    for name in ("formats_op", "styles_op"):
        response = await client.get(
            "/locality/", params={"eid": 1, "label": "artist", name: "xor"}
        )
        assert response.status_code == 422, name


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({}, True),
        ({"main_releases_only": "true"}, True),
        ({"main_releases_only": "false"}, False),
    ],
)
async def test_locality_passes_main_releases_only(
    params: dict[str, str],
    expected: bool,
    client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: dict[str, object] = {}

    async def fake(**kwargs: object) -> tuple:
        seen.update(kwargs)
        raise RuntimeError("stop")

    monkeypatch.setattr("maps.api.locality.query_locality", fake)
    response = await client.get(
        "/locality/", params={"eid": 1, "label": "artist", **params}
    )
    assert response.status_code == 404
    assert seen["main_releases_only"] is expected


@pytest.mark.asyncio
async def test_locality_rejects_a_main_releases_only_that_is_not_a_bool(
    client: httpx.AsyncClient,
) -> None:
    response = await client.get(
        "/locality/",
        params={"eid": 1, "label": "artist", "main_releases_only": "maybe"},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_locality_marks_the_vertices_that_have_more_edges_than_are_shown(
    client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    own = {
        "a3": [{"title": "Own", "url": "https://youtu.be/o"}],
        "a4": [],
    }

    def vertex(id_: str, eid: int) -> SimpleNamespace:
        return SimpleNamespace(
            country=None,
            eid=eid,
            formats=None,
            genres=None,
            id=id_,
            index=0,
            label=int(VertexLabel.ARTIST),
            name=id_,
            position=None,
            styles=None,
            videos=own.get(id_),
            year=None,
        )

    # a1 is joined to a2 and a3, and a2 to a1 only, in what is shown
    edges = [
        SimpleNamespace(
            direction=int(Direction.THIS_TO_THAT),
            name="Member Of",
            this_id=a,
            that_id=b,
        )
        for a, b in [("a1", "a2"), ("a1", "a3")]
    ]

    async def fake(**kwargs: object) -> tuple:
        return (
            [vertex("a1", 1), vertex("a2", 2), vertex("a3", 3), vertex("a4", 4)],
            edges,
            {},
            {},
            {"a1": 0, "a2": 1, "a3": 1, "a4": 1},
            {"a2": [{"title": "Song", "url": "https://youtu.be/s"}]},
            {"a3": "Debut"},
            {"a2": "Alpha, Beta", "a4": "Various"},
            # a1 has just what is shown, a2 and a4 have more, and a3 is not counted
            {"a1": 2, "a2": 5, "a4": 1},
            3,
        )

    monkeypatch.setattr("maps.api.locality.query_locality", fake)
    response = await client.get("/locality/", params={"eid": 1, "label": "artist"})
    assert response.status_code == 200
    vertices = response.json()["vertices"]
    # The videos are those of the lookup, or else the vertex's own, and omitted
    # where there are none, as when its own are an empty list
    assert {v["id"]: v.get("videos") for v in vertices} == {
        "a1": None,
        "a2": [{"title": "Song", "url": "https://youtu.be/s"}],
        "a3": [{"title": "Own", "url": "https://youtu.be/o"}],
        "a4": None,
    }
    # Set only where there are more, and omitted elsewhere
    assert {v["id"]: v.get("has_more") for v in vertices} == {
        "a1": None,
        "a2": True,
        "a3": None,
        "a4": True,
    }
    # Set only where there is a release title, and omitted elsewhere
    assert {v["id"]: v.get("title") for v in vertices} == {
        "a1": None,
        "a2": None,
        "a3": "Debut",
        "a4": None,
    }
    # Set only where there are artists, and omitted elsewhere
    assert {v["id"]: v.get("artists") for v in vertices} == {
        "a1": None,
        "a2": "Alpha, Beta",
        "a3": None,
        "a4": "Various",
    }
