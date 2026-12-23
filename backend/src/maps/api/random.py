from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from ..constants import VertexLabel, VertexLabelName
from ..query import get_random_vertex
from .dependencies import get_session
from .entities import EntityResponse, get_entity_response

router = APIRouter(prefix="/random", tags=["random"])

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/")
async def get_random_entity(
    request: Request,
    session: Session,
    label: VertexLabelName | None = None,
    main_releases_only: Annotated[
        bool,
        Query(
            description=(
                "Leave out releases and tracks that are not main releases, "
                "such as reissues"
            )
        ),
    ] = True,
) -> EntityResponse:
    """
    Get a random entity, optionally restricted by label.
    """
    if (
        vertex := await get_random_vertex(
            session,
            VertexLabel[label.name] if label else None,
            main_releases_only=main_releases_only,
        )
    ) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No vertices found")
    return get_entity_response(request, vertex)
