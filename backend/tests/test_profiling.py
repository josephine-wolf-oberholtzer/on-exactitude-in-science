import asyncio
import logging

import pytest
from maps.profiling import excluded_from_profile, profiled


@pytest.mark.asyncio
async def test_profiled_logs_the_time_and_returns_the_result(
    caplog: pytest.LogCaptureFixture,
) -> None:
    @profiled()
    async def add(a: int, b: int) -> int:
        return a + b

    with caplog.at_level(logging.INFO, logger=__name__):
        assert await add(1, b=2) == 3
    assert [record.getMessage().split(" took ")[0] for record in caplog.records] == [
        "add"
    ]
    assert caplog.records[0].name == __name__
    assert caplog.records[0].getMessage().endswith(" ms")


@pytest.mark.asyncio
async def test_profiled_logs_the_number_of_rows(
    caplog: pytest.LogCaptureFixture,
) -> None:
    @profiled(len)
    async def rows() -> list[int]:
        return [1, 2, 3]

    with caplog.at_level(logging.INFO, logger=__name__):
        await rows()
    assert caplog.records[0].getMessage().endswith(" ms (3 rows)")


@pytest.mark.asyncio
async def test_profiled_logs_a_failure_and_reraises(
    caplog: pytest.LogCaptureFixture,
) -> None:
    @profiled(len)
    async def fail() -> list[int]:
        raise RuntimeError("boom")

    with (
        caplog.at_level(logging.INFO, logger=__name__),
        pytest.raises(RuntimeError, match="boom"),
    ):
        await fail()
    # Timed, with no result to count
    assert " took " in caplog.records[0].getMessage()
    assert "rows" not in caplog.records[0].getMessage()


def _milliseconds(record: logging.LogRecord) -> float:
    return float(record.getMessage().split(" took ")[1].split(" ms")[0])


@pytest.mark.asyncio
async def test_profiled_leaves_out_excluded_time(
    caplog: pytest.LogCaptureFixture,
) -> None:
    @profiled()
    async def inner() -> None:
        with excluded_from_profile():
            await asyncio.sleep(0.2)

    @profiled()
    async def outer() -> None:
        await inner()
        with excluded_from_profile():
            await asyncio.sleep(0.2)

    with caplog.at_level(logging.INFO, logger=__name__):
        await outer()
    inner_record, outer_record = caplog.records
    # 200 ms of sleeping went unmeasured in each, and 400 ms in the outer one
    assert _milliseconds(inner_record) < 100
    assert _milliseconds(outer_record) < 100


@pytest.mark.asyncio
async def test_excluded_from_profile_is_harmless_outside_a_profiled_call() -> None:
    with excluded_from_profile():
        pass
