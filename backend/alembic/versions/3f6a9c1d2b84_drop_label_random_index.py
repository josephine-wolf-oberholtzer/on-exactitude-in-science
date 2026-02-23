"""
Drop the label-and-random index

A random pick by label does as well on ``ix_vertices_random`` alone, which is
uniform: the scan from a random point finds a vertex of any label within a few
hundred rows. Measured at 205 million vertices, that is under 25 ms even when
cold, and the index is 8 GB.

Revision ID: 3f6a9c1d2b84
Revises: 21105e4707ae
Create Date: 2026-12-23 00:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "3f6a9c1d2b84"
down_revision: str | Sequence[str] | None = "21105e4707ae"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_index("ix_vertices_label_random", table_name="vertices")


def downgrade() -> None:
    """Downgrade schema."""
    op.create_index(
        "ix_vertices_label_random", "vertices", ["label", "random"], unique=False
    )
