import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

LABELS = ["artist", "company", "master", "release", "track"]


@pytest.mark.asyncio
@pytest.mark.parametrize("label", [None, *LABELS])
async def test_random_returns_entity(
    label: str | None,
    client: httpx.AsyncClient,
    loaded_engine: AsyncEngine,
) -> None:
    params = {"label": label} if label else {}
    expected_labels = {label} if label else set(LABELS)
    for _ in range(10):
        response = await client.get("/random/", params=params)
        assert response.status_code == 200
        entity = response.json()
        assert entity["label"] in expected_labels
        # It is a real entity, and describes itself the way the entity endpoint does
        looked_up = await client.get("/entity/", params=_lookup_params(entity))
        assert looked_up.status_code == 200
        assert looked_up.json() == entity


def _lookup_params(entity: dict[str, str | int]) -> dict[str, str | int]:
    return {"id": entity["id"], "index": entity["index"], "label": entity["label"]}


@pytest.mark.asyncio
@pytest.mark.parametrize("label", [None, *LABELS])
async def test_random_not_found_when_empty(
    label: str | None, client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    response = await client.get("/random/", params={"label": label} if label else {})
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_random_rejects_unknown_label(client: httpx.AsyncClient) -> None:
    response = await client.get("/random/", params={"label": "nope"})
    assert response.status_code == 422
