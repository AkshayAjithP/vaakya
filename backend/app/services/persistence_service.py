import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal
from sqlalchemy import String, cast, delete, desc, func, literal, select, union_all
from sqlalchemy.orm import Session
from app.db.models import (
    AIUsageRecord,
    CorrectionHistory,
    RateLimitBucket,
    SavedResult,
    TransformationHistory,
    UserPreference,
    UserSession,
)
from app.schemas.correction import CorrectionRequest, CorrectionResponse, ToneOption
from app.schemas.explanations import ExplanationRequest, ExplanationResponse
from app.schemas.persistence import (
    HistoryEntryResponse,
    SavedResultCreate,
    UsageRecordResponse,
    UsageSummaryResponse,
    UserPreferenceResponse,
    UserPreferenceUpdate,
)
from app.schemas.transformations import TransformationRequest, TransformationResponse


def record_correction(
    db: Session,
    user_id: uuid.UUID,
    request: CorrectionRequest,
    response: CorrectionResponse,
) -> CorrectionHistory:
    usage = response.usage
    entry = CorrectionHistory(
        user_id=user_id,
        original_text=response.original_text,
        grammar_only=response.grammar_only,
        selected_tones=[t.value for t in request.tones],
        tone_results=[item.model_dump(mode="json") for item in response.tone_results],
        model_used=response.model_used,
        is_mock=response.is_mock,
        prompt_tokens=usage.prompt_tokens if usage else None,
        completion_tokens=usage.completion_tokens if usage else None,
        total_tokens=usage.total_tokens if usage else None,
        cost=usage.cost if usage else None,
    )
    db.add(entry)
    _add_usage_record(
        db=db,
        user_id=user_id,
        operation="grammar_correction",
        model_used=response.model_used,
        is_mock=response.is_mock,
        usage=usage,
    )
    db.commit()
    db.refresh(entry)
    return entry


def record_transformation(
    db: Session,
    user_id: uuid.UUID,
    request: TransformationRequest,
    response: TransformationResponse,
) -> TransformationHistory:
    usage = response.usage
    entry = TransformationHistory(
        user_id=user_id,
        operation=response.operation.value,
        original_text=response.original_text,
        corrected_text=None,
        instructions=request.instructions,
        results=[item.model_dump(mode="json") for item in response.results],
        model_used=response.model_used,
        is_mock=response.is_mock,
        prompt_tokens=usage.prompt_tokens if usage else None,
        completion_tokens=usage.completion_tokens if usage else None,
        total_tokens=usage.total_tokens if usage else None,
        cost=usage.cost if usage else None,
    )
    db.add(entry)
    _add_usage_record(
        db=db,
        user_id=user_id,
        operation=response.operation.value,
        model_used=response.model_used,
        is_mock=response.is_mock,
        usage=usage,
    )
    db.commit()
    db.refresh(entry)
    return entry


def record_explanation(
    db: Session,
    user_id: uuid.UUID,
    request: ExplanationRequest,
    response: ExplanationResponse,
) -> TransformationHistory:
    _ = request
    usage = response.usage
    entry = TransformationHistory(
        user_id=user_id,
        operation="explain",
        original_text=response.original_text,
        corrected_text=response.corrected_text,
        instructions=None,
        results=[item.model_dump(mode="json") for item in response.explanations],
        model_used=response.model_used,
        is_mock=response.is_mock,
        prompt_tokens=usage.prompt_tokens if usage else None,
        completion_tokens=usage.completion_tokens if usage else None,
        total_tokens=usage.total_tokens if usage else None,
        cost=usage.cost if usage else None,
    )
    db.add(entry)
    _add_usage_record(
        db=db,
        user_id=user_id,
        operation="explain",
        model_used=response.model_used,
        is_mock=response.is_mock,
        usage=usage,
    )
    db.commit()
    db.refresh(entry)
    return entry


def _add_usage_record(
    *,
    db: Session,
    user_id: uuid.UUID,
    operation: str,
    model_used: str,
    is_mock: bool,
    usage,
) -> None:
    db.add(
        AIUsageRecord(
            user_id=user_id,
            operation=operation,
            model_used=model_used,
            is_mock=is_mock,
            generation_id=usage.generation_id if usage else None,
            prompt_tokens=usage.prompt_tokens if usage else None,
            completion_tokens=usage.completion_tokens if usage else None,
            total_tokens=usage.total_tokens if usage else None,
            cost=usage.cost if usage else None,
        )
    )


def list_history(
    db: Session,
    *,
    user_id: uuid.UUID,
    search: str | None = None,
    operation: str | None = None,
    sort: Literal["newest", "oldest"] = "newest",
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[HistoryEntryResponse], int]:
    """SQL-level union, filtering, sorting, and pagination across correction and transformation histories."""
    search_clean = search.strip() if search else None
    subqueries = []

    if operation is None or operation == "grammar_correction":
        corr_stmt = select(
            CorrectionHistory.id.label("id"),
            literal("correction").label("record_type"),
            literal("grammar_correction").label("operation"),
            CorrectionHistory.created_at.label("created_at"),
        ).where(CorrectionHistory.user_id == user_id)
        if search_clean:
            corr_stmt = corr_stmt.where(
                CorrectionHistory.original_text.ilike(f"%{search_clean}%")
            )
        subqueries.append(corr_stmt)

    if operation is None or operation != "grammar_correction":
        trans_stmt = select(
            TransformationHistory.id.label("id"),
            literal("transformation").label("record_type"),
            cast(TransformationHistory.operation, String(32)).label("operation"),
            TransformationHistory.created_at.label("created_at"),
        ).where(TransformationHistory.user_id == user_id)
        if operation is not None:
            trans_stmt = trans_stmt.where(TransformationHistory.operation == operation)
        if search_clean:
            trans_stmt = trans_stmt.where(
                TransformationHistory.original_text.ilike(f"%{search_clean}%")
            )
        subqueries.append(trans_stmt)

    if not subqueries:
        return [], 0

    combined = union_all(*subqueries).subquery() if len(subqueries) > 1 else subqueries[0].subquery()

    total = int(db.scalar(select(func.count()).select_from(combined)) or 0)
    if total == 0:
        return [], 0

    order_col = (
        desc(combined.c.created_at) if sort == "newest" else combined.c.created_at.asc()
    )
    page_rows = db.execute(
        select(combined.c.id, combined.c.record_type)
        .order_by(order_col)
        .limit(limit)
        .offset(offset)
    ).all()

    corr_ids = [row.id for row in page_rows if row.record_type == "correction"]
    trans_ids = [row.id for row in page_rows if row.record_type == "transformation"]

    corr_map = (
        {
            r.id: r
            for r in db.scalars(
                select(CorrectionHistory).where(
                    CorrectionHistory.id.in_(corr_ids),
                    CorrectionHistory.user_id == user_id,
                )
            ).all()
        }
        if corr_ids
        else {}
    )
    trans_map = (
        {
            r.id: r
            for r in db.scalars(
                select(TransformationHistory).where(
                    TransformationHistory.id.in_(trans_ids),
                    TransformationHistory.user_id == user_id,
                )
            ).all()
        }
        if trans_ids
        else {}
    )

    items: list[HistoryEntryResponse] = []
    for row in page_rows:
        if row.record_type == "correction" and row.id in corr_map:
            items.append(_correction_to_history_entry(corr_map[row.id]))
        elif row.record_type == "transformation" and row.id in trans_map:
            items.append(_transformation_to_history_entry(trans_map[row.id]))

    return items, total


def cleanup_expired_records(db: Session) -> dict[str, int]:
    """Delete expired/old revoked sessions and expired rate-limit buckets."""
    now = datetime.now(timezone.utc)
    revoked_cutoff = now - timedelta(days=7)

    sessions_deleted = db.execute(
        delete(UserSession).where(
            (UserSession.expires_at < now)
            | (
                UserSession.revoked_at.is_not(None)
                & (UserSession.revoked_at < revoked_cutoff)
            )
        )
    ).rowcount or 0

    buckets_deleted = db.execute(
        delete(RateLimitBucket).where(RateLimitBucket.expires_at < now)
    ).rowcount or 0

    db.commit()
    return {
        "sessions_deleted": int(sessions_deleted),
        "rate_limit_buckets_deleted": int(buckets_deleted),
    }


def get_history_entry(
    db: Session,
    *,
    user_id: uuid.UUID,
    record_id: uuid.UUID,
) -> HistoryEntryResponse | None:
    corr = db.scalar(
        select(CorrectionHistory).where(
            CorrectionHistory.id == record_id,
            CorrectionHistory.user_id == user_id,
        )
    )
    if corr is not None:
        return _correction_to_history_entry(corr)

    trans = db.scalar(
        select(TransformationHistory).where(
            TransformationHistory.id == record_id,
            TransformationHistory.user_id == user_id,
        )
    )
    if trans is not None:
        return _transformation_to_history_entry(trans)
    return None


def delete_history_entry(
    db: Session,
    *,
    user_id: uuid.UUID,
    record_id: uuid.UUID,
) -> bool:
    corr = db.scalar(
        select(CorrectionHistory).where(
            CorrectionHistory.id == record_id,
            CorrectionHistory.user_id == user_id,
        )
    )
    if corr is not None:
        db.delete(corr)
        db.commit()
        return True

    trans = db.scalar(
        select(TransformationHistory).where(
            TransformationHistory.id == record_id,
            TransformationHistory.user_id == user_id,
        )
    )
    if trans is not None:
        db.delete(trans)
        db.commit()
        return True
    return False


def _correction_to_history_entry(row: CorrectionHistory) -> HistoryEntryResponse:
    return HistoryEntryResponse(
        id=row.id,
        record_type="correction",
        operation="grammar_correction",
        original_text=row.original_text,
        grammar_only=row.grammar_only,
        selected_tones=list(row.selected_tones),
        tone_results=list(row.tone_results),
        model_used=row.model_used,
        is_mock=row.is_mock,
        prompt_tokens=row.prompt_tokens,
        completion_tokens=row.completion_tokens,
        total_tokens=row.total_tokens,
        cost=row.cost,
        created_at=row.created_at,
    )


def _transformation_to_history_entry(row: TransformationHistory) -> HistoryEntryResponse:
    return HistoryEntryResponse(
        id=row.id,
        record_type="transformation",
        operation=row.operation,
        original_text=row.original_text,
        corrected_text=row.corrected_text,
        instructions=row.instructions,
        results=list(row.results),
        model_used=row.model_used,
        is_mock=row.is_mock,
        prompt_tokens=row.prompt_tokens,
        completion_tokens=row.completion_tokens,
        total_tokens=row.total_tokens,
        cost=row.cost,
        created_at=row.created_at,
    )


def _saved_content_hash(source_type: str, original_text: str, result_text: str) -> str:
    payload = f"{source_type}|{original_text}|{result_text}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def save_result(
    db: Session,
    *,
    user_id: uuid.UUID,
    payload: SavedResultCreate,
) -> SavedResult:
    content_hash = _saved_content_hash(
        payload.source_type, payload.original_text, payload.result_text
    )
    existing = db.scalar(
        select(SavedResult).where(
            SavedResult.user_id == user_id,
            SavedResult.content_hash == content_hash,
        )
    )
    if existing is not None:
        return existing

    saved = SavedResult(
        user_id=user_id,
        source_type=payload.source_type,
        title=payload.title,
        original_text=payload.original_text,
        result_text=payload.result_text,
        tone=payload.tone,
        model_used=payload.model_used,
        content_hash=content_hash,
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)
    return saved


def list_saved_results(
    db: Session,
    *,
    user_id: uuid.UUID,
    search: str | None = None,
) -> list[SavedResult]:
    stmt = select(SavedResult).where(SavedResult.user_id == user_id)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            SavedResult.original_text.ilike(pattern)
            | SavedResult.result_text.ilike(pattern)
            | SavedResult.title.ilike(pattern)
        )
    stmt = stmt.order_by(desc(SavedResult.created_at))
    return list(db.scalars(stmt).all())


def delete_saved_result(
    db: Session,
    *,
    user_id: uuid.UUID,
    saved_id: uuid.UUID,
) -> bool:
    saved = db.scalar(
        select(SavedResult).where(
            SavedResult.id == saved_id,
            SavedResult.user_id == user_id,
        )
    )
    if saved is None:
        return False
    db.delete(saved)
    db.commit()
    return True


def get_or_create_preferences(db: Session, user_id: uuid.UUID) -> UserPreferenceResponse:
    prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == user_id))
    if prefs is None:
        prefs = UserPreference(user_id=user_id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return _prefs_to_response(prefs)


def update_preferences(
    db: Session,
    user_id: uuid.UUID,
    payload: UserPreferenceUpdate,
) -> UserPreferenceResponse:
    from app.services.model_service import is_model_available

    cleaned_model = payload.preferred_model.strip() if payload.preferred_model else None
    if cleaned_model:
        if not is_model_available(db, cleaned_model):
            raise ValueError(
                f"Selected AI model '{cleaned_model}' is not available or is disabled."
            )
    else:
        cleaned_model = None

    prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == user_id))
    if prefs is None:
        prefs = UserPreference(user_id=user_id)
        db.add(prefs)

    prefs.preferred_tones = [t.value for t in payload.preferred_tones]
    prefs.default_mode = payload.default_mode
    prefs.preferred_model = cleaned_model
    prefs.auto_explain = payload.auto_explain
    prefs.compact_view = payload.compact_view
    db.commit()
    db.refresh(prefs)
    return _prefs_to_response(prefs)


def _prefs_to_response(prefs: UserPreference) -> UserPreferenceResponse:
    valid_tones: list[ToneOption] = []
    for raw in prefs.preferred_tones or []:
        try:
            valid_tones.append(ToneOption(raw))
        except ValueError:
            continue
    return UserPreferenceResponse(
        preferred_tones=valid_tones,
        default_mode=prefs.default_mode,
        preferred_model=prefs.preferred_model,
        auto_explain=prefs.auto_explain,
        compact_view=prefs.compact_view,
        updated_at=prefs.updated_at,
    )


def get_usage_summary(
    db: Session,
    *,
    user_id: uuid.UUID,
    limit: int = 50,
) -> UsageSummaryResponse:
    all_records = list(
        db.scalars(
            select(AIUsageRecord)
            .where(AIUsageRecord.user_id == user_id)
            .order_by(desc(AIUsageRecord.created_at))
        ).all()
    )
    total_prompt = sum(r.prompt_tokens or 0 for r in all_records)
    total_completion = sum(r.completion_tokens or 0 for r in all_records)
    total_tokens = sum(r.total_tokens or 0 for r in all_records)
    known_costs = [r.cost for r in all_records if r.cost is not None]
    total_known_cost = round(sum(known_costs), 8) if known_costs else None

    return UsageSummaryResponse(
        total_requests=len(all_records),
        total_prompt_tokens=total_prompt,
        total_completion_tokens=total_completion,
        total_tokens=total_tokens,
        total_known_cost=total_known_cost,
        records=[UsageRecordResponse.model_validate(r) for r in all_records[:limit]],
    )
