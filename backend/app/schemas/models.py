import re
import uuid
from datetime import datetime
from pydantic import BaseModel, Field, field_validator

MODEL_ID_REGEX = re.compile(r"^[a-zA-Z0-9._-]+/[a-zA-Z0-9._:-]+$")


class AIModelCreateRequest(BaseModel):
    model_id: str = Field(..., min_length=3, max_length=120)
    display_name: str = Field(..., min_length=2, max_length=120)
    provider: str = Field(..., min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    is_enabled: bool = True
    is_default: bool = False
    sort_order: int = Field(default=0, ge=0, le=10000)

    @field_validator("model_id")
    @classmethod
    def validate_model_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not MODEL_ID_REGEX.match(cleaned):
            raise ValueError(
                "Model ID must follow OpenRouter 'provider/model-name' format."
            )
        return cleaned

    @field_validator("display_name", "provider")
    @classmethod
    def validate_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Field must be at least 2 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AIModelUpdateRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=120)
    provider: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    is_enabled: bool | None = None
    is_default: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=10000)

    @field_validator("display_name", "provider")
    @classmethod
    def validate_non_empty(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Field must be at least 2 characters.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AIModelAdminResponse(BaseModel):
    id: uuid.UUID
    model_id: str
    display_name: str
    provider: str
    description: str | None = None
    is_enabled: bool
    is_default: bool
    sort_order: int
    created_by_email: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AIModelAdminListResponse(BaseModel):
    items: list[AIModelAdminResponse]
    total: int


class AIModelUserItem(BaseModel):
    id: uuid.UUID
    model_id: str
    display_name: str
    provider: str
    description: str | None = None
    is_default: bool
    sort_order: int

    model_config = {"from_attributes": True}


class AIModelUserListResponse(BaseModel):
    items: list[AIModelUserItem]
    effective_model_id: str
    preferred_model_id: str | None = None
    default_model_id: str
