"""
Vertex IDs.

A vertex's ID is a string made from its label, its entity ID and, for tracks,
its index: ``a123`` is artist 123, ``r456`` is release 456, and ``t456-3`` is
the third track of release 456. An ID can be worked out from the entity alone,
so edges can name the vertices at their ends without looking them up.
"""

import re

from .constants import VertexLabel

# In the order of ``VertexLabel``, which is also alphabetical
PREFIXES: dict[VertexLabel, str] = {
    VertexLabel.ARTIST: "a",
    VertexLabel.COMPANY: "c",
    VertexLabel.MASTER: "m",
    VertexLabel.RELEASE: "r",
    VertexLabel.TRACK: "t",
}

# The vertices that stand for junk data in the dataset. A locality leaves them
# out, along with every edge to them. "m0" is the master that a release has when
# it has none: millions of releases are subreleases of it, and nothing links them
# but that.
JUNK_VERTEX_IDS: tuple[str, ...] = ("c212", "m0")

_LABELS_BY_PREFIX = {prefix: label for label, prefix in PREFIXES.items()}
_PATTERN = re.compile(rf"^([{''.join(PREFIXES.values())}])(\d+)(?:-(\d+))?$")


def make_vertex_id(label: VertexLabel, eid: int, index: int = 0) -> str:
    """
    Make the ID of a vertex.

    Only a track has an index, and it is the only kind of vertex whose ID shows
    one. Anything else must have an index of zero.
    """
    label = VertexLabel(label)
    if eid < 0 or index < 0:
        raise ValueError(f"Negative entity ID or index: {eid}, {index}")
    if label == VertexLabel.TRACK:
        return f"{PREFIXES[label]}{eid}-{index}"
    if index:
        raise ValueError(f"A {label.name.lower()} has no index, got {index}")
    return f"{PREFIXES[label]}{eid}"


def parse_vertex_id(vertex_id: str) -> tuple[VertexLabel, int, int]:
    """
    Split the ID of a vertex into its label, entity ID and index.
    """
    if (match := _PATTERN.fullmatch(vertex_id)) is None:
        raise ValueError(f"Not a vertex ID: {vertex_id!r}")
    prefix, eid, index = match.groups()
    label = _LABELS_BY_PREFIX[prefix]
    if (index is not None) != (label == VertexLabel.TRACK):
        raise ValueError(f"Not a vertex ID: {vertex_id!r}")
    return label, int(eid), int(index or 0)
