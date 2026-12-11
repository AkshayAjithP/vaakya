"""add_access_requests_table

Revision ID: 261df33e729d
Revises: 9d161ab215e4
Create Date: 2026-12-11 17:02:02.491940

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '261df33e729d'
down_revision: Union[str, Sequence[str], None] = '9d161ab215e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'access_requests',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=False),
        sa.Column(
            'status',
            sa.String(length=24),
            server_default='pending',
            nullable=False,
        ),
        sa.Column(
            'requested_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('reviewed_by_email', sa.String(length=255), nullable=True),
        sa.Column('rejection_reason', sa.String(length=500), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')",
            name='ck_access_requests_status_valid',
        ),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        op.f('ix_access_requests_email'),
        'access_requests',
        ['email'],
        unique=False,
    )
    op.create_index(
        'ix_access_requests_status_requested',
        'access_requests',
        ['status', 'requested_at'],
        unique=False,
    )
    op.create_index(
        'uq_access_requests_pending_email',
        'access_requests',
        ['email'],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        'uq_access_requests_pending_email',
        table_name='access_requests',
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.drop_index('ix_access_requests_status_requested', table_name='access_requests')
    op.drop_index(op.f('ix_access_requests_email'), table_name='access_requests')
    op.drop_table('access_requests')
