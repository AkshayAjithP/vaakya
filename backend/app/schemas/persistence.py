import uuid
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, field_validator
from app.schemas.correction import ToneOption


class HistoryEntryResponse(BaseModel):
    id: uuid.UUID
    record_type: Literal["correction", "transformation"]
    operation: str
    original_text: str
    grammar_only: str | None = None
    selected_tones: list[str] | None = None
    tone_results: list[dict] | None = None
    corrected_text: str | None = None
    instructions: str | None = None
    results: list[dict] | None = None
    model_used: str
    is_mock: bool
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    cost: float | None = None
    created_at: datetime


class HistoryListResponse(BaseModel):
    items: list[HistoryEntryResponse]
    total: int


class SavedResultCreate(BaseModel):
    source_type: str = Field(..., min_length=1, max_length=32)
    title: str = Field(..., min_length=1, max_length=120)
    original_text: str = Field(..., min_length=1, max_length=5000)
    result_text: str = Field(..., min_length=1, max_length=10000)
    tone: str | None = Field(default=None, max_length=32)
    model_used: str | None = Field(default=None, max_length=120)

    @field_validator("source_type", "title", "original_text", "result_text")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace only.")
        return cleaned


class SavedResultResponse(BaseModel):
    id: uuid.UUID
    source_type: str
    title: str
    original_text: str
    result_text: str
    tone: str | None = None
    model_used: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SavedResultListResponse(BaseModel):
    items: list[SavedResultResponse]
    total: int


class UserPreferenceResponse(BaseModel):
    preferred_tones: list[ToneOption]
    default_mode: str
    preferred_model: str | None = None
    auto_explain: bool
    compact_view: bool
    updated_at: datetime


class UserPreferenceUpdate(BaseModel):
    preferred_tones: list[ToneOption] = Field(default_factory=lambda: [
        ToneOption.NATURAL,
        ToneOption.POLITE,
        ToneOption.PROFESSIONAL,
    ])
    default_mode: Literal[
        "grammar",
        "rephrase",
        "shorten",
        "expand",
        "improve_clarity",
        "custom",
    ] = "grammar"
    preferred_model: str | None = Field(default=None, max_length=120)
    auto_explain: bool = False
    compact_view: bool = False

    @field_validator("preferred_model")
    @classmethod
    def clean_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UsageRecordResponse(BaseModel):
    id: uuid.UUID
    operation: str
    model_used: str
    is_mock: bool
    generation_id: str | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    cost: float | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class UsageSummaryResponse(BaseModel):
    total_requests: int
    total_prompt_tokens: int
    total_completion_tokens: int
    total_tokens: int
    total_known_cost: float | None = None
    records: list[UsageRecordResponse]
