from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from backend.app.database import get_db
from backend.app.models.user import User
from backend.app.models.candidate import Candidate
from backend.app.models.interviewer import Interviewer
from backend.app.schemas.user import UserResponse, UserUpdate
from backend.app.schemas.candidate import CandidateResponse, CandidateUpdate
from backend.app.schemas.interviewer import InterviewerResponse, InterviewerUpdate
from backend.app.core.security import hash_password

router = APIRouter(tags=["Users & Profiles"])


@router.get("/users", response_model=List[UserResponse])
def list_users(role: Optional[str] = None, db: Session = Depends(get_db)):
    """List registered users with optional role filtering (candidate, interviewer, admin), newest first."""
    query = db.query(User)
    if role:
        query = query.filter(User.role == role)
    return query.order_by(User.created_at.desc()).all()


@router.get("/users/{user_id}", response_model=UserResponse)
def get_user_by_id(user_id: str, db: Session = Depends(get_db)):
    """Retrieve user details by unique User ID."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID '{user_id}' not found",
        )
    return user


@router.put("/users/{user_id}", response_model=UserResponse)
def update_user(user_id: str, update_in: UserUpdate, db: Session = Depends(get_db)):
    """Update user information (name, role, active status, password)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID '{user_id}' not found",
        )

    if update_in.email is not None and update_in.email != user.email:
        existing = db.query(User).filter(User.email == update_in.email).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Email '{update_in.email}' is already in use",
            )
        user.email = update_in.email

    if update_in.full_name is not None:
        user.full_name = update_in.full_name
    if update_in.role is not None:
        user.role = update_in.role
    if update_in.is_active is not None:
        user.is_active = update_in.is_active
    if update_in.password:
        user.password_hash = hash_password(update_in.password)

    db.commit()
    db.refresh(user)
    return user


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: str, db: Session = Depends(get_db)):
    """Delete user record and cascade attached profiles."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID '{user_id}' not found",
        )
    db.delete(user)
    db.commit()
    return None


# --- Candidate Profile Endpoints ---

@router.get("/candidates", response_model=List[CandidateResponse])
def list_candidates(db: Session = Depends(get_db)):
    """List all candidate profiles with user details (newest registered first)."""
    # Ensure every user with role='candidate' has a Candidate profile row
    cand_users = db.query(User).filter(User.role == "candidate").all()
    created_any = False
    for u in cand_users:
        if not u.candidate_profile:
            db.add(Candidate(user_id=u.id, preferred_communication_mode="isl"))
            created_any = True
    if created_any:
        db.commit()

    return (
        db.query(Candidate)
        .options(joinedload(Candidate.user))
        .order_by(Candidate.created_at.desc())
        .all()
    )


@router.get("/candidates/{candidate_id}", response_model=CandidateResponse)
def get_candidate(candidate_id: str, db: Session = Depends(get_db)):
    """Retrieve candidate profile by Candidate ID."""
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id).first()
    if not candidate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Candidate with ID '{candidate_id}' not found",
        )
    return candidate


@router.put("/candidates/{candidate_id}", response_model=CandidateResponse)
def update_candidate(candidate_id: str, update_in: CandidateUpdate, db: Session = Depends(get_db)):
    """Update candidate profile details (phone, skills, resume, comm mode)."""
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id).first()
    if not candidate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Candidate with ID '{candidate_id}' not found",
        )

    for field, val in update_in.model_dump(exclude_unset=True).items():
        setattr(candidate, field, val)

    db.commit()
    db.refresh(candidate)
    return candidate


# --- Interviewer Profile Endpoints ---

@router.get("/interviewers", response_model=List[InterviewerResponse])
def list_interviewers(db: Session = Depends(get_db)):
    """List all interviewer profiles (newest first)."""
    int_users = db.query(User).filter(User.role == "interviewer").all()
    created_any = False
    for u in int_users:
        if not u.interviewer_profile:
            db.add(Interviewer(user_id=u.id, department="Engineering", designation="Interviewer"))
            created_any = True
    if created_any:
        db.commit()

    return (
        db.query(Interviewer)
        .options(joinedload(Interviewer.user))
        .order_by(Interviewer.created_at.desc())
        .all()
    )


@router.get("/interviewers/{interviewer_id}", response_model=InterviewerResponse)
def get_interviewer(interviewer_id: str, db: Session = Depends(get_db)):
    """Retrieve interviewer profile by Interviewer ID."""
    interviewer = db.query(Interviewer).filter(Interviewer.id == interviewer_id).first()
    if not interviewer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interviewer with ID '{interviewer_id}' not found",
        )
    return interviewer


@router.put("/interviewers/{interviewer_id}", response_model=InterviewerResponse)
def update_interviewer(interviewer_id: str, update_in: InterviewerUpdate, db: Session = Depends(get_db)):
    """Update interviewer profile details (department, designation)."""
    interviewer = db.query(Interviewer).filter(Interviewer.id == interviewer_id).first()
    if not interviewer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interviewer with ID '{interviewer_id}' not found",
        )

    for field, val in update_in.model_dump(exclude_unset=True).items():
        setattr(interviewer, field, val)

    db.commit()
    db.refresh(interviewer)
    return interviewer

