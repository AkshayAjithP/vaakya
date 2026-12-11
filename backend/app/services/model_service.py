import uuid
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.models import AIModel, User, UserPreference
from app.schemas.models import AIModelCreateRequest, AIModelUpdateRequest
from app.services.allowlist_service import record_auth_audit

_MODEL_ADVISORY_LOCK_ID = 61269520


class ModelConfigurationError(RuntimeError):
    """Raised when no valid enabled default AI model is configured."""


class ModelConflictError(ValueError):
    """Raised when attempting to add a duplicate model_id."""


class ModelNotFoundError(LookupError):
    """Raised when a requested AI model record does not exist."""


class ModelRuleError(ValueError):
    """Raised when a model mutation violates business or safety invariants."""


def _acquire_model_lock(db: Session) -> None:
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        db.execute(
            text("SELECT pg_advisory_xact_lock(:lock_id)"),
            {"lock_id": _MODEL_ADVISORY_LOCK_ID},
        )


def list_enabled_models(db: Session) -> list[AIModel]:
    """Return all enabled AI models ordered for user selection."""
    return list(
        db.scalars(
            select(AIModel)
            .where(AIModel.is_enabled.is_(True))
            .order_by(AIModel.sort_order.asc(), AIModel.display_name.asc())
        ).all()
    )


def list_all_models(db: Session) -> list[AIModel]:
    """Return all AI models (enabled and disabled) for administrators."""
    return list(
        db.scalars(
            select(AIModel).order_by(AIModel.sort_order.asc(), AIModel.display_name.asc())
        ).all()
    )


def get_default_model(db: Session) -> AIModel:
    """Return the active, enabled default AI model or raise ModelConfigurationError."""
    default_model = db.scalar(
        select(AIModel).where(
            AIModel.is_default.is_(True),
            AIModel.is_enabled.is_(True),
        )
    )
    if default_model is None:
        raise ModelConfigurationError("No enabled default AI model is configured.")
    return default_model


def is_model_available(db: Session, model_id: str) -> bool:
    """Return True iff the given model_id exists in ai_models and is enabled."""
    cleaned = model_id.strip()
    if not cleaned:
        return False
    row = db.scalar(
        select(AIModel.id).where(
            AIModel.model_id == cleaned,
            AIModel.is_enabled.is_(True),
        )
    )
    return row is not None


def resolve_effective_model(db: Session, user: User) -> str:
    """Resolve the model_id to use for an authenticated user server-side."""
    settings = get_settings()
    if not isinstance(db, Session):
        return settings.openrouter_model

    total_models = int(db.scalar(select(func.count(AIModel.id))) or 0)
    if total_models == 0 and settings.use_mock_ai:
        return settings.openrouter_model

    pref_model = db.scalar(
        select(UserPreference.preferred_model).where(UserPreference.user_id == user.id)
    )
    if pref_model:
        enabled_pref = db.scalar(
            select(AIModel.model_id).where(
                AIModel.model_id == pref_model,
                AIModel.is_enabled.is_(True),
            )
        )
        if enabled_pref is not None:
            return enabled_pref

    return get_default_model(db).model_id


def add_model(
    db: Session,
    payload: AIModelCreateRequest,
    *,
    admin_user: User,
    ip_address: str | None = None,
) -> AIModel:
    """Create a new AIModel entry, atomically handling default switching."""
    _acquire_model_lock(db)

    existing = db.scalar(select(AIModel).where(AIModel.model_id == payload.model_id))
    if existing is not None:
        raise ModelConflictError("An AI model with this model ID already exists.")

    if payload.is_default and not payload.is_enabled:
        raise ModelRuleError("The default AI model must be enabled.")

    has_any_default = db.scalar(select(AIModel.id).where(AIModel.is_default.is_(True)))
    effective_is_default = payload.is_default or (has_any_default is None and payload.is_enabled)

    if effective_is_default:
        db.execute(
            update(AIModel)
            .where(AIModel.is_default.is_(True))
            .values(is_default=False)
        )
        db.flush()

    entry = AIModel(
        model_id=payload.model_id,
        display_name=payload.display_name,
        provider=payload.provider,
        description=payload.description,
        is_enabled=payload.is_enabled,
        is_default=effective_is_default,
        sort_order=payload.sort_order,
        created_by_email=admin_user.email,
    )
    db.add(entry)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise ModelConflictError("An AI model with this model ID already exists.") from exc

    record_auth_audit(
        db,
        email=admin_user.email,
        user_id=admin_user.id,
        event_type="admin_model_add",
        detail=f"Added AI model {entry.model_id} (default={entry.is_default})",
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(entry)
    return entry


def update_model(
    db: Session,
    model_uuid: uuid.UUID,
    payload: AIModelUpdateRequest,
    *,
    admin_user: User,
    ip_address: str | None = None,
) -> AIModel:
    """Update model metadata, enabled state, or default status atomically."""
    _acquire_model_lock(db)

    entry = db.scalar(select(AIModel).where(AIModel.id == model_uuid).with_for_update())
    if entry is None:
        raise ModelNotFoundError("AI model not found.")

    prev_enabled = entry.is_enabled
    prev_default = entry.is_default

    new_enabled = entry.is_enabled if payload.is_enabled is None else payload.is_enabled
    new_default = entry.is_default if payload.is_default is None else payload.is_default

    if new_default and not new_enabled:
        raise ModelRuleError("The default AI model must remain enabled.")
    if prev_default and payload.is_default is False:
        raise ModelRuleError(
            "Cannot unset the default model directly. Select another model as default instead."
        )
    if prev_default and not new_enabled:
        raise ModelRuleError(
            "Cannot disable the current default model. Set another enabled model as default first."
        )

    if prev_enabled and not new_enabled:
        enabled_count = int(
            db.scalar(select(func.count(AIModel.id)).where(AIModel.is_enabled.is_(True))) or 0
        )
        if enabled_count <= 1:
            raise ModelRuleError("Cannot disable the last enabled AI model.")

    if new_default and not prev_default:
        db.execute(
            update(AIModel)
            .where(AIModel.id != entry.id, AIModel.is_default.is_(True))
            .values(is_default=False)
        )
        db.flush()

    if payload.display_name is not None:
        entry.display_name = payload.display_name
    if payload.provider is not None:
        entry.provider = payload.provider
    if "description" in payload.model_fields_set:
        entry.description = payload.description
    if payload.sort_order is not None:
        entry.sort_order = payload.sort_order

    entry.is_enabled = new_enabled
    entry.is_default = new_default
    db.flush()

    if prev_enabled != new_enabled:
        record_auth_audit(
            db,
            email=admin_user.email,
            user_id=admin_user.id,
            event_type="admin_model_enable" if new_enabled else "admin_model_disable",
            detail=f"{'Enabled' if new_enabled else 'Disabled'} AI model {entry.model_id}",
            ip_address=ip_address,
        )
    if new_default and not prev_default:
        record_auth_audit(
            db,
            email=admin_user.email,
            user_id=admin_user.id,
            event_type="admin_model_default",
            detail=f"Set {entry.model_id} as default AI model",
            ip_address=ip_address,
        )
    if (
        prev_enabled == new_enabled
        and prev_default == new_default
        and (
            payload.display_name is not None
            or payload.provider is not None
            or "description" in payload.model_fields_set
            or payload.sort_order is not None
        )
    ):
        record_auth_audit(
            db,
            email=admin_user.email,
            user_id=admin_user.id,
            event_type="admin_model_update",
            detail=f"Updated metadata for AI model {entry.model_id}",
            ip_address=ip_address,
        )

    db.commit()
    db.refresh(entry)
    return entry


def delete_model(
    db: Session,
    model_uuid: uuid.UUID,
    *,
    admin_user: User,
    ip_address: str | None = None,
) -> None:
    """Safely remove an AI model while preserving historical usage and audit logs."""
    _acquire_model_lock(db)

    entry = db.scalar(select(AIModel).where(AIModel.id == model_uuid).with_for_update())
    if entry is None:
        raise ModelNotFoundError("AI model not found.")

    if entry.is_default:
        raise ModelRuleError(
            "Cannot delete the current default model. Set another enabled model as default first."
        )

    if entry.is_enabled:
        enabled_count = int(
            db.scalar(select(func.count(AIModel.id)).where(AIModel.is_enabled.is_(True))) or 0
        )
        if enabled_count <= 1:
            raise ModelRuleError("Cannot delete the last enabled AI model.")

    target_model_id = entry.model_id

    # Clear user preferences referencing the removed model so users cleanly use the default
    db.execute(
        update(UserPreference)
        .where(UserPreference.preferred_model == target_model_id)
        .values(preferred_model=None)
    )
    db.delete(entry)
    record_auth_audit(
        db,
        email=admin_user.email,
        user_id=admin_user.id,
        event_type="admin_model_remove",
        detail=f"Removed AI model {target_model_id}",
        ip_address=ip_address,
    )
    db.commit()
