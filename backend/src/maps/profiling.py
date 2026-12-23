import contextvars
import functools
import logging
import time
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from typing import Any, TypeVar, cast

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.sql.expression import ClauseElement, Executable

F = TypeVar("F", bound=Callable[..., Awaitable[Any]])

explain_logger = logging.getLogger("maps.explain")

# Seconds spent so far on work that profiled timings leave out, shared by the
# profiled calls nested in one another
_excluded: contextvars.ContextVar[list[float]] = contextvars.ContextVar("excluded")


@contextmanager
def excluded_from_profile() -> Iterator[None]:
    """
    Leave the time spent in this block out of the timings of the enclosing
    ``@profiled`` calls, for diagnostics that would otherwise skew them.
    """
    start = time.perf_counter()
    try:
        yield
    finally:
        if (excluded := _excluded.get(None)) is not None:
            excluded[0] += time.perf_counter() - start


def profiled(
    rows: Callable[[Any], int] | None = None,
) -> Callable[[F], F]:
    """
    Log how long an async function takes, at INFO, to the logger of the module
    that defines it. The function keeps its signature.

    A call that raises is timed and logged too. If ``rows`` is given, it
    turns the result into a size to log alongside the time.
    """

    def decorator(function: F) -> F:
        logger = logging.getLogger(function.__module__)

        @functools.wraps(function)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            excluded = _excluded.get(None)
            token = None
            if excluded is None:
                excluded = [0.0]
                token = _excluded.set(excluded)
            excluded_at_start = excluded[0]
            start = time.perf_counter()
            size: int | None = None
            try:
                result = await function(*args, **kwargs)
                if rows is not None:
                    size = rows(result)
                return result
            finally:
                elapsed = (
                    time.perf_counter() - start - (excluded[0] - excluded_at_start)
                ) * 1000
                if token is not None:
                    _excluded.reset(token)
                if size is None:
                    logger.info("%s took %.1f ms", function.__name__, elapsed)
                else:
                    logger.info(
                        "%s took %.1f ms (%d rows)", function.__name__, elapsed, size
                    )

        return cast(F, wrapper)

    return decorator


class _Explain(Executable, ClauseElement):
    """
    ``EXPLAIN (ANALYZE, BUFFERS)`` of a statement, compiled and bound the same
    way as the statement itself, so the plan is for exactly the query that runs.
    """

    inherit_cache = False

    def __init__(self, statement: ClauseElement) -> None:
        self.statement = statement


@compiles(_Explain)
def _compile_explain(element: _Explain, compiler: Any, **kwargs: Any) -> str:
    return "EXPLAIN (ANALYZE, BUFFERS) " + compiler.process(element.statement, **kwargs)


async def explain_analyze(
    session: AsyncSession, statement: ClauseElement, label: str
) -> None:
    """
    Log Postgres's ``EXPLAIN (ANALYZE, BUFFERS)`` plan for a statement, if the
    ``maps.explain`` logger is at DEBUG.

    This runs the statement an extra time, so it is off unless asked for, and
    its time is left out of ``@profiled`` timings. It never raises: the plan is
    a diagnostic, and a failure to get one is logged and skipped.
    """
    if not explain_logger.isEnabledFor(logging.DEBUG):
        return
    with excluded_from_profile():
        try:
            # In a savepoint, so that a database error here can't leave the
            # caller's transaction aborted
            async with session.begin_nested():
                result = await session.execute(_Explain(statement))
                plan = "\n".join(result.scalars())
        except Exception:
            explain_logger.warning("Could not explain %s", label, exc_info=True)
            return
    explain_logger.debug("EXPLAIN ANALYZE %s\n%s", label, plan)
