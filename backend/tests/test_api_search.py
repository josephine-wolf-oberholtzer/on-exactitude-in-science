import logging

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine


@pytest.mark.asyncio
async def test_search(client: httpx.AsyncClient, named_engine: AsyncEngine) -> None:
    response = await client.get("/search/", params={"name": "bjork"})
    assert response.status_code == 200
    results = response.json()["results"]
    assert [(r["label"], r["name"]) for r in results] == [
        ("artist", "Björk"),
        ("company", "Björk Records"),
    ]
    # Each result links to its entity endpoint
    assert results[0]["url"] == "/entity/?id=1&label=artist"
    # Only tracks have a release
    assert all(r["title"] is None for r in results)
    entity = await client.get(results[0]["url"])
    body = entity.json()
    assert (body["id"], body["index"], body["label"]) == (1, 0, "artist")


@pytest.mark.asyncio
async def test_search_track_url(
    client: httpx.AsyncClient, named_engine: AsyncEngine
) -> None:
    response = await client.get("/search/", params={"name": "venus as a boy"})
    [result] = response.json()["results"]
    assert result["label"] == "track"
    assert result["url"] == "/entity/?id=3&label=track&index=4"
    # A track also reports the release it appears on
    assert result["title"] == "Debut"
    assert result["year"] == 1993
    # With the artists of that release, as it has none of its own
    assert result["artists"] == "Björk"


@pytest.mark.asyncio
async def test_search_artists_of_releases_and_none_for_artists(
    client: httpx.AsyncClient, named_engine: AsyncEngine
) -> None:
    results = (await client.get("/search/", params={"name": "debut"})).json()["results"]
    assert {(r["label"], r["artists"]) for r in results} == {("release", "Björk")}
    results = (await client.get("/search/", params={"name": "bjork"})).json()["results"]
    assert all(r["artists"] is None for r in results)


@pytest.mark.asyncio
async def test_search_year_only_for_releases_and_tracks(
    client: httpx.AsyncClient, named_engine: AsyncEngine
) -> None:
    response = await client.get("/search/", params={"name": "debut"})
    [result] = response.json()["results"]
    assert (result["label"], result["year"]) == ("release", 1993)
    response = await client.get("/search/", params={"name": "bjork"})
    assert all(r["year"] is None for r in response.json()["results"])


@pytest.mark.asyncio
async def test_search_restricts_by_label(
    client: httpx.AsyncClient, named_engine: AsyncEngine
) -> None:
    response = await client.get(
        "/search/", params={"name": "bjork", "label": "company"}
    )
    assert [r["name"] for r in response.json()["results"]] == ["Björk Records"]


@pytest.mark.asyncio
async def test_search_respects_limit(
    client: httpx.AsyncClient, named_engine: AsyncEngine
) -> None:
    response = await client.get("/search/", params={"name": "bjork", "limit": 1})
    assert len(response.json()["results"]) == 1


@pytest.mark.asyncio
async def test_search_too_short_returns_nothing(
    client: httpx.AsyncClient, named_engine: AsyncEngine
) -> None:
    response = await client.get("/search/", params={"name": "bj"})
    assert response.status_code == 200
    assert response.json() == {"results": []}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "params",
    [{}, {"name": "bjork", "label": "nope"}, {"name": "bjork", "limit": 0}],
    ids=["missing-name", "unknown-label", "limit-too-small"],
)
async def test_search_validates_parameters(
    params: dict[str, str | int], client: httpx.AsyncClient
) -> None:
    response = await client.get("/search/", params=params)
    assert response.status_code == 422


def _explained(caplog: pytest.LogCaptureFixture) -> list[str]:
    return [
        record.getMessage()
        for record in caplog.records
        if record.name == "maps.explain" and record.levelno == logging.DEBUG
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("label", [None, "artist"])
async def test_search_logs_explain_analyze_when_enabled(
    client: httpx.AsyncClient,
    named_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
    label: str | None,
) -> None:
    params = {"name": "bjork", **({"label": label} if label else {})}
    with caplog.at_level(logging.DEBUG, logger="maps.explain"):
        response = await client.get("/search/", params=params)
    assert response.status_code == 200
    # The search, and then the release titles of its tracks
    message, titles = _explained(caplog)
    assert message.startswith("EXPLAIN ANALYZE search by name")
    assert titles.startswith("EXPLAIN ANALYZE release titles")
    assert "Execution Time" in message
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


@pytest.mark.asyncio
async def test_search_logs_its_time_and_rows(
    client: httpx.AsyncClient,
    named_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.INFO, logger="maps.query"):
        await client.get("/search/", params={"name": "venus as a boy"})
    [message] = [
        r.getMessage()
        for r in caplog.records
        if "get_vertices_by_name" in r.getMessage()
    ]
    # The vertices, not the pair of them and their release titles
    assert "(1 rows)" in message


@pytest.mark.asyncio
async def test_search_does_not_explain_by_default(
    client: httpx.AsyncClient,
    named_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.INFO):
        await client.get("/search/", params={"name": "bjork"})
    assert not _explained(caplog)


@pytest.mark.asyncio
async def test_search_too_short_is_not_explained(
    client: httpx.AsyncClient,
    named_engine: AsyncEngine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.DEBUG, logger="maps.explain"):
        response = await client.get("/search/", params={"name": "bj"})
    assert response.json() == {"results": []}
    assert not _explained(caplog)
