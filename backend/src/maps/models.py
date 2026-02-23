import datetime
from typing import TypedDict

from sqlalchemy import Index, String, text
from sqlalchemy.dialects.postgresql import ARRAY, DATE, JSONB, SMALLINT
from sqlalchemy.orm import DeclarativeBase, Mapped, MappedAsDataclass, mapped_column

from .constants import VertexLabel

# The vertices that a search by name looks at: any that is not a release or a
# track, and the releases and tracks that are primary, which are the only ones
# with a primacy. The rest are reissues and the like, and several times more
# numerous. It is the predicate of the name index, and a query can use that index
# only if it spells out this expression in full, constants included.
SEARCHABLE_PREDICATE = (
    f"CASE WHEN label IN ({int(VertexLabel.RELEASE)}, {int(VertexLabel.TRACK)}) "
    "THEN primacy IS TRUE ELSE true END"
)


class VideoDict(TypedDict):
    title: str
    url: str


class Base(MappedAsDataclass, DeclarativeBase):
    """
    Base for ORM models.
    """


class Vertex(Base):
    """
    A vertex.
    """

    __tablename__ = "vertices"

    # Made from the label, entity ID and index: see ``maps.ids``. Compared byte
    # by byte ("C"), which is faster than a locale's rules and always orders
    # the same way.
    id: Mapped[str] = mapped_column(String(collation="C"), primary_key=True)
    # The entity's ID within the Discogs system, and the track's index within
    # its release, or zero for anything else. They are what the ID is made of.
    eid: Mapped[int]
    label: Mapped[VertexLabel] = mapped_column(SMALLINT)
    index: Mapped[int] = mapped_column(SMALLINT)

    name: Mapped[str] = mapped_column(String)
    random: Mapped[float]
    dataset: Mapped[datetime.date] = mapped_column(DATE)

    country: Mapped[str | None]
    formats: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    genres: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    position: Mapped[str | None]
    primacy: Mapped[bool | None]
    styles: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    videos: Mapped[list[VideoDict] | None] = mapped_column(JSONB)
    year: Mapped[int | None]

    __table_args__ = (
        Index(
            "ix_vertices_name_trigram",
            text("immutable_unaccent(name) gin_trgm_ops"),
            postgresql_using="gin",
            postgresql_where=text(SEARCHABLE_PREDICATE),
        ),
        Index("ix_vertices_random", "random"),
    )


class Edge(Base):
    """
    An edge.
    """

    __tablename__ = "edges"

    # The IDs of the vertices at the ends: see ``maps.ids``. Every edge is stored
    # twice, once from each end, so a vertex's edges are all under its own ID.
    this_id: Mapped[str] = mapped_column(String(collation="C"), primary_key=True)
    that_id: Mapped[str] = mapped_column(String(collation="C"), primary_key=True)
    direction: Mapped[int] = mapped_column(SMALLINT, primary_key=True)
    name: Mapped[str] = mapped_column(primary_key=True)
    dataset: Mapped[datetime.date] = mapped_column(DATE)
