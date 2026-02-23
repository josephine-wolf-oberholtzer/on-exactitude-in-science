from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from ..constants import VertexLabel, VertexLabelName
from ..query import get_vertices_by_name
from .dependencies import get_session
from .utility import get_vertex_url

router = APIRouter(prefix="/search", tags=["search"])

# Only releases and their tracks are identified by the year they came out
YEAR_LABELS = (VertexLabel.RELEASE, VertexLabel.TRACK)

Session = Annotated[AsyncSession, Depends(get_session)]


class SearchResult(BaseModel):
    # The names of the artists of a release, master or track, comma-separated
    artists: str | None = None
    id: int
    index: int
    label: str
    name: str
    # Only set for tracks: its place on its release, as "A2" or "3"
    position: str | None = None
    # Only set for tracks: the title of the release it is on
    title: str | None = None
    url: str
    year: int | None = None


class SearchResponse(BaseModel):
    results: list[SearchResult]


@router.get("/")
async def get_entities_by_name(
    request: Request,
    session: Session,
    name: Annotated[str, Query(description="Name to search for")],
    label: VertexLabelName | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> SearchResponse:
    """
    Search entities by name, most similar first.

    Releases and tracks include the year, if known.

    Fewer than three characters returns no results.
    """
    vertices, release_titles, artists = await get_vertices_by_name(
        session,
        name,
        label=VertexLabel[label.name] if label else None,
        limit=limit,
    )
    return SearchResponse(
        results=[
            SearchResult(
                artists=artists.get(vertex.id),
                id=vertex.eid,
                index=vertex.index,
                label=VertexLabel(vertex.label).name.lower(),
                name=vertex.name,
                position=vertex.position,
                title=release_titles.get(vertex.id),
                url=get_vertex_url(request, vertex),
                year=vertex.year if vertex.label in YEAR_LABELS else None,
            )
            for vertex in vertices
        ]
    )
