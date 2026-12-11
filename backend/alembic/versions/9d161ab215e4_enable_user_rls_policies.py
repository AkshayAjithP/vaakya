"""enable_user_rls_policies

Revision ID: 9d161ab215e4
Revises: 61269520f2fa
Create Date: 2026-12-11 13:45:01.747662

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9d161ab215e4'
down_revision: Union[str, Sequence[str], None] = '61269520f2fa'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


PROTECTED_TABLES = (
    'correction_histories',
    'transformation_histories',
    'saved_results',
    'ai_usage_records',
    'user_preferences',
)

_USER_MATCH_EXPR = "user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid"


def upgrade() -> None:
    """Enable and force PostgreSQL Row-Level Security on private user tables."""
    for table in PROTECTED_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY;")
        op.execute(
            f"CREATE POLICY {table}_select_own ON {table} "
            f"FOR SELECT USING ({_USER_MATCH_EXPR});"
        )
        op.execute(
            f"CREATE POLICY {table}_insert_own ON {table} "
            f"FOR INSERT WITH CHECK ({_USER_MATCH_EXPR});"
        )
        op.execute(
            f"CREATE POLICY {table}_update_own ON {table} "
            f"FOR UPDATE USING ({_USER_MATCH_EXPR}) WITH CHECK ({_USER_MATCH_EXPR});"
        )
        op.execute(
            f"CREATE POLICY {table}_delete_own ON {table} "
            f"FOR DELETE USING ({_USER_MATCH_EXPR});"
        )


def downgrade() -> None:
    """Remove PostgreSQL Row-Level Security policies from private user tables."""
    for table in reversed(PROTECTED_TABLES):
        op.execute(f"DROP POLICY IF EXISTS {table}_delete_own ON {table};")
        op.execute(f"DROP POLICY IF EXISTS {table}_update_own ON {table};")
        op.execute(f"DROP POLICY IF EXISTS {table}_insert_own ON {table};")
        op.execute(f"DROP POLICY IF EXISTS {table}_select_own ON {table};")
        op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY;")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;")
