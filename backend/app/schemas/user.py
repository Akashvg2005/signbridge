from datetime import datetime
from typing import Optional, Literal
from pydantic import BaseModel, EmailStr, ConfigDict


class UserBase(BaseModel):
    email: str
    full_name: str
    role: Literal["candidate", "interviewer", "admin"]
    is_active: bool = True


class UserCreate(UserBase):
    password: str
    # Optional profile details on registration
    phone: Optional[str] = None
    education: Optional[str] = None
    skills: Optional[str] = None
    resume_url: Optional[str] = None
    preferred_communication_mode: Optional[str] = "isl"
    department: Optional[str] = None
    designation: Optional[str] = None


class UserUpdate(BaseModel):
    email: Optional[str] = None
    full_name: Optional[str] = None
    role: Optional[Literal["candidate", "interviewer", "admin"]] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None


class UserLogin(BaseModel):
    email: str
    password: str


class UserResponse(UserBase):
    id: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
