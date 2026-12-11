import uuid
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator


class AccessRequestSubmitRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class AccessRequestSubmitResponse(BaseModel):
    message: str


class AccessRequestRejectRequest(BaseModel):
    rejection_reason: str | None = Field(default=None, max_length=500)

    @field_validator("rejection_reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AccessRequestResponse(BaseModel):
    id: uuid.UUID
    email: str
    status: Literal["pending", "approved", "rejected"]
    requested_at: datetime
    reviewed_at: datetime | None = None
    reviewed_by_email: str | None = None
    rejection_reason: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AccessRequestListResponse(BaseModel):
    items: list[AccessRequestResponse]
    total: int
    pending_count: int
