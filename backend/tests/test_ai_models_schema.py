import os
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from app.core.config import get_settings
from app.db.models import AIModel

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://akshay@localhost:5432/akshara_spudatha_test",
)


@pytest.fixture(scope="module")
def pg_models_session_factory():
    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))

    alembic_cfg = Config("alembic.ini")
    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        get_settings.cache_clear()
        command.upgrade(alembic_cfg, "883974f57b5c")
        command.upgrade(alembic_cfg, "head")
    finally:
        if original_db_url is not None:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()

    SessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    yield engine, SessionLocal
    engine.dispose()


def test_ai_models_migration_upgrade_downgrade_and_seed(pg_models_session_factory):
    engine, SessionLocal = pg_models_session_factory
    inspector = inspect(engine)

    assert "ai_models" in set(inspector.get_table_names())
    cols = {c["name"]: c for c in inspector.get_columns("ai_models")}
    for expected in (
        "id",
        "model_id",
        "display_name",
        "provider",
        "description",
        "is_enabled",
        "is_default",
        "sort_order",
        "created_by_email",
        "created_at",
        "updated_at",
    ):
        assert expected in cols

    index_names = {idx["name"] for idx in inspector.get_indexes("ai_models")}
    assert "ix_ai_models_model_id" in index_names
    assert "ix_ai_models_enabled_sort" in index_names
    assert "uq_ai_models_single_default" in index_names

    # Verify seeded initial production model
    with SessionLocal() as db:
        seeded = db.scalar(
            select(AIModel).where(AIModel.model_id == "meta/muse-ember-1.1:free")
        )
        assert seeded is not None
        assert seeded.display_name == "Muse Ember 1.1 (Free)"
        assert seeded.provider == "Meta"
        assert seeded.is_enabled is True
        assert seeded.is_default is True

    # Verify downgrade to 883974f57b5c and re-upgrade to head
    alembic_cfg = Config("alembic.ini")
    original_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    try:
        get_settings.cache_clear()
        command.downgrade(alembic_cfg, "883974f57b5c")
        assert "ai_models" not in set(inspect(engine).get_table_names())

        command.upgrade(alembic_cfg, "head")
        assert "ai_models" in set(inspect(engine).get_table_names())
    finally:
        if original_db_url is not None:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        get_settings.cache_clear()


def test_ai_model_creation_defaults_and_constraints(pg_models_session_factory):
    _, SessionLocal = pg_models_session_factory
    with SessionLocal() as db:
        m1 = AIModel(
            model_id="  openai/gpt-4o-mini ",
            display_name="GPT-4o Mini",
            provider="OpenAI",
            description="Fast and accurate model",
            sort_order=1,
            created_by_email="  Admin@Example.COM ",
        )
        db.add(m1)
        db.commit()
        db.refresh(m1)

        assert m1.model_id == "openai/gpt-4o-mini"
        assert m1.is_enabled is True
        assert m1.is_default is False
        assert m1.created_by_email == "admin@example.com"

        # Unique model_id constraint
        dup_id = AIModel(
            model_id="openai/gpt-4o-mini",
            display_name="Duplicate",
            provider="OpenAI",
        )
        db.add(dup_id)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Partial unique default constraint (seeded model already has is_default=True)
        second_default = AIModel(
            model_id="anthropic/claude-3.5-haiku",
            display_name="Claude 3.5 Haiku",
            provider="Anthropic",
            is_default=True,
        )
        db.add(second_default)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
