import datetime
from collections.abc import Iterator

import pytest
from maps.constants import Direction, EdgeLabel, VertexLabel
from maps.etl import Artist, Company, Master, Release
from maps.ids import make_vertex_id


def with_reversed(edge_dicts: list[dict]) -> list[dict]:
    """
    Turn expected edge dicts, written with the ends as (label, eid, index), into
    ones with vertex IDs, each followed by its reverse.
    """
    edges = [
        {
            "direction": edge_dict["direction"],
            "name": edge_dict["name"],
            "that_id": make_vertex_id(
                edge_dict["that_label"], edge_dict["that_eid"], edge_dict["that_index"]
            ),
            "this_id": make_vertex_id(
                edge_dict["this_label"], edge_dict["this_eid"], edge_dict["this_index"]
            ),
        }
        for edge_dict in edge_dicts
    ]
    reverses = [
        {
            **edge,
            "direction": Direction(-edge["direction"]),
            "that_id": edge["this_id"],
            "this_id": edge["that_id"],
        }
        for edge in edges
    ]
    return [*edges, *reverses]


def with_ids(vertex_dicts: list[dict]) -> list[dict]:
    """
    Add vertex IDs to expected vertex dicts.
    """
    return [
        {**d, "id": make_vertex_id(d["label"], d["eid"], d["index"])}
        for d in vertex_dicts
    ]


@pytest.fixture
def today() -> datetime.date:
    return datetime.date.today()


@pytest.mark.parametrize(
    "artist_id, expected_edge_dicts",
    [
        (
            1,
            [
                {
                    "direction": Direction.BIDIRECTIONAL,
                    "name": EdgeLabel.ALIAS_OF,
                    "that_eid": that_id,
                    "that_index": 0,
                    "that_label": VertexLabel.ARTIST,
                    "this_eid": 1,
                    "this_index": 0,
                    "this_label": VertexLabel.ARTIST,
                }
                for that_id in (239, 16055, 19541, 25227, 196957, 278760, 439150)
            ],
        ),
    ],
)
def test_Artist_to_edge_dicts(
    artist_id: int,
    artists_iterator: Iterator[Artist],
    expected_edge_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_artist := next(artists_iterator)).id != artist_id:
        continue
    assert actual_artist.to_edge_dicts(today) == [
        {**d, "dataset": today} for d in with_reversed(expected_edge_dicts)
    ]


@pytest.mark.parametrize(
    "artist_id, expected_vertex_dicts",
    [
        (
            1,
            [
                {
                    "eid": 1,
                    "index": 0,
                    "label": VertexLabel.ARTIST,
                    "name": "The Persuader",
                    "random": ...,
                },
            ],
        ),
    ],
)
def test_Artist_to_vertex_dicts(
    artist_id: int,
    artists_iterator: Iterator[Artist],
    expected_vertex_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_artist := next(artists_iterator)).id != artist_id:
        continue
    assert [
        dict_ | {"random": ...} for dict_ in actual_artist.to_vertex_dicts(today)
    ] == [{**d, "dataset": today} for d in with_ids(expected_vertex_dicts)]


@pytest.mark.parametrize(
    "company_id, expected_edge_dicts",
    [
        (
            1,
            [
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": EdgeLabel.SUBSIDIARY_OF,
                    "that_eid": 1,
                    "that_index": 0,
                    "that_label": VertexLabel.COMPANY,
                    "this_eid": this_id,
                    "this_index": 0,
                    "this_label": VertexLabel.COMPANY,
                }
                for this_id in (
                    31405,
                    41841,
                    86537,
                    153760,
                    277579,
                    294738,
                    488315,
                    1560615,
                )
            ],
        ),
    ],
)
def test_Company_to_edge_dicts(
    company_id: int,
    companies_iterator: Iterator[Company],
    expected_edge_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_company := next(companies_iterator)).id != company_id:
        continue
    assert actual_company.to_edge_dicts(today) == [
        {**d, "dataset": today} for d in with_reversed(expected_edge_dicts)
    ]


@pytest.mark.parametrize(
    "company_id, expected_vertex_dicts",
    [
        (
            1,
            [
                {
                    "eid": 1,
                    "index": 0,
                    "label": VertexLabel.COMPANY,
                    "name": "Planet E",
                    "random": ...,
                },
            ],
        ),
    ],
)
def test_Company_to_vertex_dicts(
    company_id: int,
    companies_iterator: Iterator[Company],
    expected_vertex_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_company := next(companies_iterator)).id != company_id:
        continue
    assert [
        dict_ | {"random": ...} for dict_ in actual_company.to_vertex_dicts(today)
    ] == [{**d, "dataset": today} for d in with_ids(expected_vertex_dicts)]


@pytest.mark.parametrize(
    "master_id, expected_edge_dicts",
    [
        (18500, []),
    ],
)
def test_Master_to_edge_dicts(
    master_id: int,
    masters_iterator: Iterator[Master],
    expected_edge_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_master := next(masters_iterator)).id != master_id:
        continue
    assert actual_master.to_edge_dicts(today) == [
        {**d, "dataset": today} for d in with_reversed(expected_edge_dicts)
    ]


@pytest.mark.parametrize(
    "master_id, expected_vertex_dicts",
    [
        (
            18500,
            [
                {
                    "eid": 18500,
                    "index": 0,
                    "label": VertexLabel.MASTER,
                    "name": "New Soil",
                    "random": ...,
                },
            ],
        ),
    ],
)
def test_Master_to_vertex_dicts(
    master_id: int,
    masters_iterator: Iterator[Master],
    expected_vertex_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_master := next(masters_iterator)).id != master_id:
        continue
    assert [
        dict_ | {"random": ...} for dict_ in actual_master.to_vertex_dicts(today)
    ] == [{**d, "dataset": today} for d in with_ids(expected_vertex_dicts)]


@pytest.mark.parametrize(
    "release_id, expected_edge_dicts",
    [
        (
            1,
            [
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": EdgeLabel.RELEASED_BY,
                    "that_eid": 1,
                    "that_index": 0,
                    "that_label": VertexLabel.ARTIST,
                    "this_eid": 1,
                    "this_index": 0,
                    "this_label": VertexLabel.RELEASE,
                },
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": EdgeLabel.RELEASED_ON,
                    "that_eid": 5,
                    "that_index": 0,
                    "that_label": VertexLabel.COMPANY,
                    "this_eid": 1,
                    "this_index": 0,
                    "this_label": VertexLabel.RELEASE,
                },
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": "Music By",
                    "that_eid": 1,
                    "that_index": 0,
                    "that_label": VertexLabel.RELEASE,
                    "this_eid": 239,
                    "this_index": 0,
                    "this_label": VertexLabel.ARTIST,
                },
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": "Pressed By",
                    "that_eid": 1,
                    "that_index": 0,
                    "that_label": VertexLabel.RELEASE,
                    "this_eid": 56025,
                    "this_index": 0,
                    "this_label": VertexLabel.COMPANY,
                },
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": "Recorded At",
                    "that_eid": 1,
                    "that_index": 0,
                    "that_label": VertexLabel.RELEASE,
                    "this_eid": 271046,
                    "this_index": 0,
                    "this_label": VertexLabel.COMPANY,
                },
                {
                    "direction": Direction.THIS_TO_THAT,
                    "name": "Subrelease Of",
                    "that_eid": 1660109,
                    "that_index": 0,
                    "that_label": VertexLabel.MASTER,
                    "this_eid": 1,
                    "this_index": 0,
                    "this_label": VertexLabel.RELEASE,
                },
                *(
                    {
                        "direction": Direction.THIS_TO_THAT,
                        "name": EdgeLabel.INCLUDED_ON,
                        "that_eid": 1,
                        "that_index": 0,
                        "that_label": VertexLabel.RELEASE,
                        "this_eid": 1,
                        "this_index": track_index,
                        "this_label": VertexLabel.TRACK,
                    }
                    for track_index in range(1, 7)
                ),
            ],
        ),
    ],
)
def test_Release_to_edge_dicts(
    release_id: int,
    releases_iterator: Iterator[Release],
    expected_edge_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_release := next(releases_iterator)).id != release_id:
        continue
    assert actual_release.to_edge_dicts(today) == [
        {**d, "dataset": today} for d in with_reversed(expected_edge_dicts)
    ]


@pytest.mark.parametrize(
    "release_id, expected_vertex_dicts",
    [
        (
            1,
            [
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 0,
                    "label": VertexLabel.RELEASE,
                    "name": "Stockholm",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "videos": [
                        {
                            "title": "The Persuader - Östermalm",
                            "url": "https://www.youtube.com/watch?v=MpmbntGDyNE",
                        },
                        {
                            "title": "The Persuader - Vasastaden",
                            "url": "https://www.youtube.com/watch?v=Cawyll0pOI4",
                        },
                        {
                            "title": "The Persuader - Kungsholmen",
                            "url": "https://www.youtube.com/watch?v=XExCZfMCXdo",
                        },
                        {
                            "title": "The Persuader - Södermalm",
                            "url": "https://www.youtube.com/watch?v=WDZqiENap_U",
                        },
                        {
                            "title": "The Persuader - Norrmalm",
                            "url": "https://www.youtube.com/watch?v=EBBHR3EMN50",
                        },
                        {
                            "title": "The Persuader - Gamla Stan",
                            "url": "https://www.youtube.com/watch?v=afMHNll9EVM",
                        },
                    ],
                    "year": 1999,
                },
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 1,
                    "label": VertexLabel.TRACK,
                    "name": "Östermalm",
                    "position": "A",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "year": 1999,
                },
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 2,
                    "label": VertexLabel.TRACK,
                    "name": "Vasastaden",
                    "position": "B1",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "year": 1999,
                },
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 3,
                    "label": VertexLabel.TRACK,
                    "name": "Kungsholmen",
                    "position": "B2",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "year": 1999,
                },
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 4,
                    "label": VertexLabel.TRACK,
                    "name": "Södermalm",
                    "position": "C1",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "year": 1999,
                },
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 5,
                    "label": VertexLabel.TRACK,
                    "name": "Norrmalm",
                    "position": "C2",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "year": 1999,
                },
                {
                    "country": "Sweden",
                    "formats": ['12"', "33 ⅓ RPM", "Vinyl"],
                    "genres": ["Electronic"],
                    "eid": 1,
                    "index": 6,
                    "label": VertexLabel.TRACK,
                    "name": "Gamla Stan",
                    "position": "D",
                    "primacy": True,
                    "random": ...,
                    "styles": ["Deep House"],
                    "year": 1999,
                },
            ],
        ),
    ],
)
def test_Release_to_vertex_dicts(
    release_id: int,
    releases_iterator: Iterator[Release],
    expected_vertex_dicts: list[dict],
    today: datetime.date,
) -> None:
    while (actual_release := next(releases_iterator)).id != release_id:
        continue
    assert [
        dict_ | {"random": ...} for dict_ in actual_release.to_vertex_dicts(today)
    ] == [{**d, "dataset": today} for d in with_ids(expected_vertex_dicts)]


def test_Release_to_edge_dicts_pairs_each_edge_with_its_reverse(
    releases_iterator: Iterator[Release], today: datetime.date
) -> None:
    edge_dicts = next(releases_iterator).to_edge_dicts(today)
    assert edge_dicts
    assert len(edge_dicts) % 2 == 0
    for edge, reverse in zip(
        edge_dicts[: len(edge_dicts) // 2], edge_dicts[len(edge_dicts) // 2 :]
    ):
        assert reverse["direction"] == -edge["direction"]
        assert reverse["name"] == edge["name"]
        assert reverse["this_id"] == edge["that_id"]
        assert reverse["that_id"] == edge["this_id"]


def test_vertex_and_edge_ids(
    releases_iterator: Iterator[Release], today: datetime.date
) -> None:
    """
    Vertices and the edges that end at them agree on IDs, spelled out here.
    """
    release = next(releases_iterator)
    vertices = release.to_vertex_dicts(today)
    ids = [vertex["id"] for vertex in vertices]
    assert ids[0] == f"r{release.id}"
    assert ids[1:] == [f"t{release.id}-{i}" for i in range(1, len(ids))]
    assert len(set(ids)) == len(ids)
    # Every edge starts and ends at a vertex that this release could have
    for edge in release.to_edge_dicts(today):
        assert edge["this_id"] != edge["that_id"]
        for end in (edge["this_id"], edge["that_id"]):
            assert end[0] in "acmrt"
