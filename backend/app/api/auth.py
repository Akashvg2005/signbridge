import logging
from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.config import get_settings
from backend.app.models.user import User
from backend.app.models.candidate import Candidate
from backend.app.models.interviewer import Interviewer
from backend.app.schemas.user import UserCreate, UserLogin, UserResponse, TokenResponse
from backend.app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(user_in: UserCreate, db: Session = Depends(get_db)):
    """
    FR-01: Register a new user (candidate, interviewer, admin) with hashed password
    and automatic candidate/interviewer profile creation.
    """
    existing = db.query(User).filter(User.email == user_in.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User with email '{user_in.email}' already exists",
        )

    # Create User
    new_user = User(
        email=user_in.email,
        password_hash=hash_password(user_in.password),
        full_name=user_in.full_name,
        role=user_in.role,
        is_active=user_in.is_active,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Create role-specific profile
    if user_in.role == "candidate":
        candidate_profile = Candidate(
            user_id=new_user.id,
            phone=user_in.phone,
            education=user_in.education,
            skills=user_in.skills,
            resume_url=user_in.resume_url,
            preferred_communication_mode=user_in.preferred_communication_mode or "isl",
        )
        db.add(candidate_profile)
        db.commit()
    elif user_in.role == "interviewer":
        interviewer_profile = Interviewer(
            user_id=new_user.id,
            department=user_in.department or "Engineering",
            designation=user_in.designation or "Interviewer",
        )
        db.add(interviewer_profile)
        db.commit()

    # Generate JWT
    token = create_access_token({
        "sub": new_user.id,
        "email": new_user.email,
        "role": new_user.role,
    })

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(new_user),
    )


@router.post("/login", response_model=TokenResponse)
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    """
    FR-02: Authenticate user via email and password, returning JWT access token.
    """
    user = db.query(User).filter(User.email == credentials.email).first()
    if not user or not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive. Please contact administrator.",
        )

    token = create_access_token({
        "sub": user.id,
        "email": user.email,
        "role": user.role,
    })

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.get("/me", tags=["Authentication"])
def get_current_user_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    FR-02 & FR-03: Return profile and role data of the currently authenticated user.
    """
    profile_data = None
    if current_user.role == "candidate" and current_user.candidate_profile:
        cp = current_user.candidate_profile
        profile_data = {
            "candidate_id": cp.id,
            "phone": cp.phone,
            "education": cp.education,
            "skills": cp.skills,
            "resume_url": cp.resume_url,
            "preferred_communication_mode": cp.preferred_communication_mode,
        }
    elif current_user.role == "interviewer" and current_user.interviewer_profile:
        ip = current_user.interviewer_profile
        profile_data = {
            "interviewer_id": ip.id,
            "department": ip.department,
            "designation": ip.designation,
        }

    return {
        "user": UserResponse.model_validate(current_user),
        "profile": profile_data,
    }

