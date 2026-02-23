import math
import traceback
from collections import Counter
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from ..constants import Direction, VertexLabel, VertexLabelName
from ..models import VideoDict
from ..query import CENTER_LIMIT, NEIGHBOR_LIMIT, BooleanOp, center_page_size
from ..query import get_locality as query_locality
from .dependencies import get_session

router = APIRouter(prefix="/locality", tags=["locality"])

Session = Annotated[AsyncSession, Depends(get_session)]


class LocalityVertex(BaseModel):
    # The names of the artists of a release, master or track, comma-separated
    artists: str | None = None
    # Omitted when zero
    child_count: int | None = None
    country: str | None = None
    # Hops from the center vertex, which is at zero
    distance: int
    eid: int
    formats: list[str] | None = None
    genres: list[str] | None = None
    # Set when the vertex has edges that the locality does not show: it has more
    # in all than are shown among these vertices, whatever the filters, and not
    # only those of the current filters. Omitted when it has none.
    has_more: bool | None = None
    # Made from the label, entity ID and, for a track, its index: a123, r456,
    # t456-3
    id: str
    # Only set for tracks, which share their release's ID
    index: int | None = None
    label: str
    name: str
    position: str | None = None
    styles: list[str] | None = None
    # Only set for tracks: the title of the release it is on
    title: str | None = None
    videos: list[VideoDict] | None = None
    year: int | None = None


class LocalityEdge(BaseModel):
    direction: Direction
    name: str
    # The IDs of the vertices at the ends
    that_id: str
    this_id: str


class Pagination(BaseModel):
    # The one-based number of this page
    page: int
    # How many pages there are, given the page size and the total
    page_count: int
    # How many of the center vertex's neighbors are on each page. The rest of the
    # requested size is the center vertex, and neighbors further out.
    page_size: int
    # The total number of neighbors of the center vertex that match the filters
    total: int


class LocalityResponse(BaseModel):
    # The distinct values across all vertices, sorted
    countries: list[str]
    # The center vertex's edge counts, keyed by edge name
    edge_counts: dict[str, int]
    edges: list[LocalityEdge]
    formats: list[str]
    genres: list[str]
    # The ID of the center vertex
    id: str
    pagination: Pagination
    styles: list[str]
    vertices: list[LocalityVertex]


def _parse_years(years: str | None) -> tuple[int | None, int | None]:
    """
    Parse a ``START:END`` range, either end of which may be empty.
    """
    if not years:
        return (None, None)
    start, _, end = years.partition(":")
    return (int(start) if start else None, int(end) if end else None)


@router.get("/", response_model_exclude_none=True)
async def get_locality(
    session: Session,
    eid: int,
    label: VertexLabelName,
    center_limit: Annotated[
        int,
        Query(
            ge=5,
            le=250,
            description="Maximum neighbors of the center vertex on a page",
        ),
    ] = CENTER_LIMIT,
    countries: Annotated[set[str] | None, Query()] = None,
    formats: Annotated[set[str] | None, Query()] = None,
    formats_op: Annotated[
        BooleanOp,
        Query(description="Whether a vertex must have any (or) or all (and) formats"),
    ] = BooleanOp.OR,
    genres: Annotated[set[str] | None, Query()] = None,
    index: int = 0,
    labels: Annotated[set[VertexLabelName] | None, Query()] = None,
    main_releases_only: Annotated[
        bool,
        Query(
            description=(
                "Leave out releases and tracks that are not main releases, "
                "such as reissues"
            )
        ),
    ] = True,
    neighbor_limit: Annotated[
        int,
        Query(
            ge=5,
            le=50,
            description="Maximum neighbors of each further vertex",
        ),
    ] = NEIGHBOR_LIMIT,
    page: Annotated[int, Query(ge=1, description="One-based page number")] = 1,
    roles: Annotated[set[str] | None, Query()] = None,
    styles: Annotated[set[str] | None, Query()] = None,
    styles_op: Annotated[
        BooleanOp,
        Query(description="Whether a vertex must have any (or) or all (and) styles"),
    ] = BooleanOp.OR,
    total_limit: Annotated[
        int,
        Query(
            ge=5,
            le=1000,
            description="Maximum vertices in all, including the center vertex",
        ),
    ] = 500,
    years: Annotated[
        str | None,
        Query(
            description=(
                "Inclusive range of years as START:END. Either end may be left "
                "empty: 1990:1999, 1990:, :1999"
            ),
            pattern=r"^\d*:\d*$",
        ),
    ] = None,
) -> LocalityResponse:
    """
    Get the neighborhood of an entity: nearby vertices and the edges among them.

    The response carries the center vertex's edge counts, grouped by edge name,
    and every vertex carries a count of its children.
    """
    # No limit is more than the one it is part of
    center_limit = min(center_limit, total_limit)
    neighbor_limit = min(neighbor_limit, center_limit)
    # Pages go by the center vertex's neighbors, however many more vertices come
    # with them
    page_size = center_page_size(center_limit, total_limit)
    try:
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
        ) = await query_locality(
            center_eid=eid,
            center_index=index,
            center_label=VertexLabel[label.name],
            countries=countries,
            formats=formats,
            formats_op=formats_op,
            genres=genres,
            center_limit=center_limit,
            labels={VertexLabel[name.name] for name in labels} if labels else None,
            main_releases_only=main_releases_only,
            neighbor_limit=neighbor_limit,
            offset=(page - 1) * page_size,
            roles=roles,
            session=session,
            styles=styles,
            styles_op=styles_op,
            total_limit=total_limit,
            years=_parse_years(years),
        )
    except RuntimeError:
        traceback.print_exc()
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No {label.value} {eid}")
    center_vertex = vertices[0]
    # How many of the edges that are shown touch each vertex
    shown_edge_counts = Counter(
        end for edge in edges for end in {edge.this_id, edge.that_id}
    )
    return LocalityResponse(
        countries=sorted({v.country for v in vertices if v.country}),
        edge_counts=edge_counts,
        edges=[
            LocalityEdge(
                direction=Direction(edge.direction),
                name=edge.name,
                that_id=edge.that_id,
                this_id=edge.this_id,
            )
            for edge in sorted(
                edges,
                key=lambda edge: (
                    edge.name,
                    edge.this_id,
                    edge.that_id,
                    edge.direction,
                ),
            )
        ],
        formats=sorted({f for v in vertices for f in v.formats or []}),
        genres=sorted({g for v in vertices for g in v.genres or []}),
        id=center_vertex.id,
        pagination=Pagination(
            page=page,
            page_count=math.ceil(center_neighbor_count / page_size),
            page_size=page_size,
            total=center_neighbor_count,
        ),
        styles=sorted({s for v in vertices for s in v.styles or []}),
        vertices=[
            LocalityVertex(
                artists=artists.get(vertex.id),
                child_count=child_counts.get(vertex.id) or None,
                country=vertex.country,
                distance=distances[vertex.id],
                eid=vertex.eid,
                formats=vertex.formats,
                genres=vertex.genres,
                has_more=True
                if vertex_edge_counts.get(vertex.id, 0) > shown_edge_counts[vertex.id]
                else None,
                id=vertex.id,
                index=vertex.index if vertex.label == VertexLabel.TRACK else None,
                label=VertexLabel(vertex.label).name.lower(),
                name=vertex.name,
                position=vertex.position,
                styles=vertex.styles,
                title=release_titles.get(vertex.id),
                # Those shared through a master, or else its own, and none if empty
                videos=videos.get(vertex.id) or vertex.videos or None,
                year=vertex.year,
            )
            for vertex in sorted(vertices, key=lambda vertex: vertex.id)
        ],
    )
