"""Drop the retired mentor message store.

Export any required conversation history before upgrading. A downgrade
restores the table and constraints only.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_drop_mentor_messages"
down_revision: str = "0007_remove_mentor_mode"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_table("mentor_messages")


def downgrade() -> None:
    op.create_table(
        "mentor_messages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("session_id", sa.String(length=64), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("page", sa.String(length=100), nullable=True),
        sa.Column("subject_id", sa.Integer(), nullable=True),
        sa.Column("task_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["subject_id"], ["subjects.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["task_id"], ["tasks.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_mentor_messages_user_session_created_at",
        "mentor_messages",
        ["user_id", "session_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_mentor_messages_subject_id",
        "mentor_messages",
        ["subject_id"],
        unique=False,
    )
    op.create_index(
        "ix_mentor_messages_task_id",
        "mentor_messages",
        ["task_id"],
        unique=False,
    )
