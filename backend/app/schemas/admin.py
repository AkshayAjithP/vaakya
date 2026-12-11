import uuid
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, field_validator


class ApprovedUserCreateRequest(BaseModel):
    email: EmailStr
    is_admin: bool = False
    notes: str | None = Field(default=None, max_length=255)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ApprovedUserUpdateRequest(BaseModel):
    is_active: bool | None = None
    is_admin: bool | None = None
    notes: str | None = Field(default=None, max_length=255)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ApprovedUserResponse(BaseModel):
    id: uuid.UUID
    email: str
    is_active: bool
    is_admin: bool
    notes: str | None = None
    added_by_email: str | None = None
    is_bootstrap_admin: bool = False
    created_at: datetime
    updated_at: datetime


class ApprovedUserListResponse(BaseModel):
    items: list[ApprovedUserResponse]
    total: int


class AuthAuditLogResponse(BaseModel):
    id: uuid.UUID
    email: str
    event_type: str
    detail: str | None = None
    ip_address: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthAuditLogListResponse(BaseModel):
    items: list[AuthAuditLogResponse]
    total: int


class AdminSummaryResponse(BaseModel):
    total_approved: int
    active_users: int
    disabled_users: int
    administrators: int
    recent_logins_24h: int
