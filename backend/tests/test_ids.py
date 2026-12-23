import pytest
from maps.constants import VertexLabel
from maps.ids import make_vertex_id, parse_vertex_id


@pytest.mark.parametrize(
    ("label", "eid", "index", "expected"),
    [
        (VertexLabel.ARTIST, 123, 0, "a123"),
        (VertexLabel.COMPANY, 7, 0, "c7"),
        (VertexLabel.MASTER, 1, 0, "m1"),
        (VertexLabel.RELEASE, 456, 0, "r456"),
        (VertexLabel.TRACK, 456, 3, "t456-3"),
        (VertexLabel.TRACK, 456, 0, "t456-0"),
        (VertexLabel.ARTIST, 0, 0, "a0"),
    ],
)
def test_make_and_parse_round_trip(
    label: VertexLabel, eid: int, index: int, expected: str
) -> None:
    assert make_vertex_id(label, eid, index) == expected
    assert parse_vertex_id(expected) == (label, eid, index)


def test_index_defaults_to_zero() -> None:
    assert make_vertex_id(VertexLabel.RELEASE, 5) == "r5"


@pytest.mark.parametrize("label", [VertexLabel.ARTIST, VertexLabel.RELEASE])
def test_only_a_track_has_an_index(label: VertexLabel) -> None:
    with pytest.raises(ValueError, match="no index"):
        make_vertex_id(label, 1, 2)


@pytest.mark.parametrize("eid, index", [(-1, 0), (1, -1)])
def test_make_rejects_negatives(eid: int, index: int) -> None:
    with pytest.raises(ValueError, match="Negative"):
        make_vertex_id(VertexLabel.TRACK, eid, index)


@pytest.mark.parametrize(
    "vertex_id",
    [
        "",
        "a",
        "123",
        "x123",
        "a-1",
        "a1-2",
        "r1-2",
        "t1",
        "t1-",
        "t-1",
        "a 1",
        "a1\n",
        "A1",
        "t1-2-3",
        "a1.5",
        "a+1",
    ],
)
def test_parse_rejects_malformed_ids(vertex_id: str) -> None:
    with pytest.raises(ValueError, match="Not a vertex ID"):
        parse_vertex_id(vertex_id)


def test_ids_sort_by_label_like_the_labels_do() -> None:
    ids = [
        make_vertex_id(label, 9) if label != VertexLabel.TRACK else "t9-1"
        for label in VertexLabel
    ]
    assert ids == sorted(ids)
