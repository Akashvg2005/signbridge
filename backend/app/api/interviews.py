import uuid
from datetime import timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models.interview import Interview
from backend.app.models.candidate import Candidate
from backend.app.models.interviewer import Interviewer
from backend.app.models.question import Question, InterviewQuestion
from backend.app.schemas.interview import (
    InterviewCreate,
    InterviewUpdate,
    InterviewResponse,
)
from backend.app.schemas.question import (
    InterviewQuestionCreate,
    InterviewQuestionResponse,
)

router = APIRouter(prefix="/interviews", tags=["Interviews"])


@router.post("", response_model=InterviewResponse, status_code=status.HTTP_201_CREATED)
def create_interview(interview_in: InterviewCreate, db: Session = Depends(get_db)):
    """
    FR-04: Schedule a new interview session.
    Validates candidate and interviewer existence, auto-generates meeting room ID if omitted,
    and attaches assigned interview questions (FR-05).
    """
    candidate = db.query(Candidate).filter(Candidate.id == interview_in.candidate_id).first()
    if not candidate:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Candidate with ID '{interview_in.candidate_id}' not found",
        )

    interviewer = db.query(Interviewer).filter(Interviewer.id == interview_in.interviewer_id).first()
    if not interviewer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interviewer with ID '{interview_in.interviewer_id}' not found",
        )

    room_id = interview_in.meeting_room_id or f"sb-room-{uuid.uuid4().hex[:12]}"

    # Verify meeting_room_id uniqueness
    existing_room = db.query(Interview).filter(Interview.meeting_room_id == room_id).first()
    if existing_room:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Meeting room ID '{room_id}' is already assigned",
        )

    sched_start = interview_in.scheduled_start
    if sched_start.tzinfo is not None:
        sched_start = sched_start.astimezone(timezone.utc)
    else:
        sched_start = sched_start.replace(tzinfo=timezone.utc)

    new_interview = Interview(
        title=interview_in.title,
        candidate_id=interview_in.candidate_id,
        interviewer_id=interview_in.interviewer_id,
        scheduled_start=sched_start,
        duration_minutes=interview_in.duration_minutes,
        status=interview_in.status,
        meeting_room_id=room_id,
        notes=interview_in.notes,
    )
    db.add(new_interview)
    db.commit()
    db.refresh(new_interview)

    # Attach initial questions if provided
    if interview_in.questions:
        for order, q_text in enumerate(interview_in.questions, start=1):
            # Create question in bank if text
            q = Question(
                question_text=q_text,
                category="technical",
                difficulty="medium",
                interviewer_id=interviewer.id,
            )
            db.add(q)
            db.commit()
            db.refresh(q)

            iq = InterviewQuestion(
                interview_id=new_interview.id,
                question_id=q.id,
                question_order=order,
                custom_prompt=q_text,
                status="pending",
            )
            db.add(iq)
        db.commit()
        db.refresh(new_interview)

    return new_interview


@router.get("", response_model=List[InterviewResponse])
def list_interviews(
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    candidate_id: Optional[str] = None,
    interviewer_id: Optional[str] = None,
):
    """List scheduled and active interviews with optional filtering by status, candidate, or interviewer."""
    query = db.query(Interview)
    if status:
        query = query.filter(Interview.status == status)
    if candidate_id:
        query = query.filter(
            (Interview.candidate_id == candidate_id) |
            Interview.candidate.has(Candidate.user_id == candidate_id)
        )
    if interviewer_id:
        query = query.filter(
            (Interview.interviewer_id == interviewer_id) |
            Interview.interviewer.has(Interviewer.user_id == interviewer_id)
        )
    return query.order_by(Interview.scheduled_start.desc()).all()


@router.get("/{interview_id}", response_model=InterviewResponse)
def get_interview_by_id(interview_id: str, db: Session = Depends(get_db)):
    """Retrieve full details of a specific interview session."""
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{interview_id}' not found",
        )
    return interview


@router.put("/{interview_id}", response_model=InterviewResponse)
def update_interview(
    interview_id: str,
    update_in: InterviewUpdate,
    db: Session = Depends(get_db),
):
    """
    Update interview details (title, timing, status: scheduled|in_progress|completed|cancelled, notes).
    """
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{interview_id}' not found",
        )

    for field, val in update_in.model_dump(exclude_unset=True).items():
        if field == "scheduled_start" and val is not None:
            val = val.astimezone(timezone.utc) if val.tzinfo is not None else val.replace(tzinfo=timezone.utc)
        setattr(interview, field, val)

    db.commit()
    db.refresh(interview)
    return interview


@router.delete("/{interview_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_interview(interview_id: str, db: Session = Depends(get_db)):
    """Delete an interview session and cascade its questions, transcripts, and predictions."""
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{interview_id}' not found",
        )
    db.delete(interview)
    db.commit()
    return None


@router.post("/{interview_id}/questions", response_model=InterviewQuestionResponse, status_code=status.HTTP_201_CREATED)
def add_question_to_interview(
    interview_id: str,
    question_in: InterviewQuestionCreate,
    db: Session = Depends(get_db),
):
    """
    FR-05: Add a question to an interview session.
    """
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{interview_id}' not found",
        )

    if question_in.question_id:
        q = db.query(Question).filter(Question.id == question_in.question_id).first()
        if not q:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Question with ID '{question_in.question_id}' not found",
            )

    iq = InterviewQuestion(
        interview_id=interview_id,
        question_id=question_in.question_id,
        question_order=question_in.question_order,
        custom_prompt=question_in.custom_prompt,
        status=question_in.status,
    )
    db.add(iq)
    db.commit()
    db.refresh(iq)
    return iq


@router.get("/{interview_id}/questions", response_model=List[InterviewQuestionResponse])
def list_interview_questions(interview_id: str, db: Session = Depends(get_db)):
    """List all questions assigned to an interview session in order."""
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview with ID '{interview_id}' not found",
        )
    return db.query(InterviewQuestion).filter(InterviewQuestion.interview_id == interview_id).order_by(InterviewQuestion.question_order).all()
