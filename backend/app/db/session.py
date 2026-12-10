from collections.abc import Generator
from functools import lru_cache
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker
from app.core.config import get_settings


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    connect_args: dict[str, str] = {}
    if settings.database_url.startswith("postgresql"):
        sslmode = settings.db_sslmode.strip() or ("require" if settings.is_production else "")
        if sslmode and "sslmode=" not in settings.database_url:
            connect_args["sslmode"] = sslmode

    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_recycle=settings.db_pool_recycle,
        pool_timeout=settings.db_pool_timeout,
        connect_args=connect_args,
    )


def dispose_engine() -> None:
    """Gracefully close pooled DB connections on application shutdown."""
    if get_engine.cache_info().currsize > 0:
        get_engine().dispose()
        get_engine.cache_clear()


def get_session_factory() -> sessionmaker[Session]:
    return sessionmaker(
        bind=get_engine(),
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy 2.0 session."""
    session_local = get_session_factory()
    db = session_local()
    try:
        yield db
    finally:
        db.close()
